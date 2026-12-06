import { $ } from 'bun'
import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installJdk, jdkHome, jdkToolPath, pinnedJdks, type Pins } from './jdks.ts'

const tar =
  process.platform === 'win32'
    ? join(Bun.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar'

/** A .tar.gz holding `<folder>/[inside/]bin/java`, standing in for a JDK archive, such as `inside` = `Contents/Home`. */
async function archive(folder: string, inside = '') {
  const source = mkdtempSync(join(tmpdir(), 'gtnh-jdk-source-'))
  await mkdir(join(source, folder, inside, 'bin'), { recursive: true })
  await writeFile(join(source, folder, inside, 'bin', 'java'), 'a java launcher')
  const file = join(source, 'jdk.tar.gz')
  await $`${tar} -czf ${file} -C ${source} ${folder}`.quiet()
  return new Uint8Array(await Bun.file(file).arrayBuffer())
}

const archives = new Map<string, Uint8Array<ArrayBuffer>>()
let downloads = 0
const served = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch: (request) => {
    downloads++
    const bytes = archives.get(new URL(request.url).pathname)
    return bytes ? new Response(bytes) : new Response('missing', { status: 404 })
  },
})
afterAll(() => served.stop(true))

/** Serves an archive and returns a pin for it. */
async function pinned(name: string, inside?: string) {
  const bytes = await archive(name, inside)
  archives.set(`/${name}.tar.gz`, bytes)
  return {
    url: `http://127.0.0.1:${served.port}/${name}.tar.gz`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    folder: name,
  }
}
const cache = () => mkdtempSync(join(tmpdir(), 'gtnh-jdk-cache-'))

test('downloads, checks and unpacks a pinned JDK once, then reuses it', async () => {
  const directory = cache()
  const pins: Pins = { java8: { 'test-x64': await pinned('test-jdk') } }
  const home = await installJdk(directory, 'java8', pins, 'test-x64')
  expect(home).toBe(join(directory, 'jdks', 'test-jdk'))
  expect(await readFile(join(home!, 'bin', 'java'), 'utf8')).toBe('a java launcher')
  const before = downloads
  expect(await installJdk(directory, 'java8', pins, 'test-x64')).toBe(home)
  expect(downloads).toBe(before)
  expect(readdirSync(join(directory, 'jdks')).sort()).toEqual(['test-jdk', 'test-jdk.sha256'])
})

test("moves a macOS bundle's Contents/Home up, so the JDK's home is its folder", async () => {
  const directory = cache()
  const pins: Pins = { java25: { 'test-arm64': await pinned('test-bundle', 'Contents/Home') } }
  const home = await installJdk(directory, 'java25', pins, 'test-arm64')
  expect(home).toBe(join(directory, 'jdks', 'test-bundle'))
  expect(jdkHome(directory, 'java25', pins, 'test-arm64')).toBe(home)
  expect(await readFile(join(home!, 'bin', 'java'), 'utf8')).toBe('a java launcher')
})

test('two installs at once both end with the JDK in place', async () => {
  const directory = cache()
  const pins: Pins = { java17: { 'test-x64': await pinned('test-race') } }
  const [one, two] = await Promise.all([
    installJdk(directory, 'java17', pins, 'test-x64'),
    installJdk(directory, 'java17', pins, 'test-x64'),
  ])
  expect(one).toBe(two!)
  expect(await readFile(join(one!, 'bin', 'java'), 'utf8')).toBe('a java launcher')
})

test('refuses an archive whose hash differs and keeps nothing of it', async () => {
  const directory = cache()
  const pins: Pins = {
    java8: { 'test-x64': { ...(await pinned('test-bad')), sha256: '0'.repeat(64) } },
  }
  await expect(installJdk(directory, 'java8', pins, 'test-x64')).rejects.toThrow('is pinned')
  expect(readdirSync(join(directory, 'jdks'))).toEqual([])
})

test('leaves a system without a pin to PATH', async () => {
  expect(await installJdk(cache(), 'java8', {}, 'other-arm64')).toBeUndefined()
  expect(jdkHome(cache(), 'java8', {}, 'other-arm64')).toBeUndefined()
})

test("pins every JDK for 64-bit Windows and Apple Silicon, and names each tool in the Java 25's bin", () => {
  for (const pins of Object.values(pinnedJdks))
    expect(Object.keys(pins).sort()).toEqual(['darwin-arm64', 'win32-x64'])
  const platform = `${process.platform}-${process.arch}`
  if (pinnedJdks.java25[platform]) {
    expect(jdkToolPath('/cache', 'jcmd')).toBe(
      join(
        '/cache',
        'jdks',
        'jdk-25.0.5+8',
        'bin',
        process.platform === 'win32' ? 'jcmd.exe' : 'jcmd',
      ),
    )
  }
  expect(existsSync(jdkToolPath(cache()))).toBe(false)
})
