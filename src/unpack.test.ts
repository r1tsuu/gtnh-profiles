import { $ } from 'bun'
import { expect, test } from 'bun:test'
import { strToU8, zipSync } from 'fflate'
import { existsSync, mkdtempSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unpack } from './unpack.ts'

const temporary = (name: string) => mkdtempSync(join(tmpdir(), `gtnh-unpack-${name}-`))

test('unpacks a jar, leaving out an excluded folder', async () => {
  const folder = temporary('zip')
  const archive = join(folder, 'natives.jar')
  await writeFile(
    archive,
    zipSync({
      'liblwjgl.dylib': strToU8('native'),
      'META-INF/MANIFEST.MF': strToU8('Manifest-Version: 1.0\n'),
    }),
  )
  const into = join(folder, 'out')
  await unpack(archive, into, { exclude: ['META-INF'] })
  expect(await readFile(join(into, 'liblwjgl.dylib'), 'utf8')).toBe('native')
  expect(existsSync(join(into, 'META-INF'))).toBe(false)
})

test("unpacks a jar in full when the excluded folder isn't there", async () => {
  const folder = temporary('zip-plain')
  const archive = join(folder, 'natives.jar')
  await writeFile(archive, zipSync({ 'jinput.dll': strToU8('native') }))
  await unpack(archive, join(folder, 'out'), { exclude: ['META-INF'] })
  expect(await readFile(join(folder, 'out', 'jinput.dll'), 'utf8')).toBe('native')
})

test('unpacks a .tar.gz into a folder it creates', async () => {
  const folder = temporary('tar')
  await mkdir(join(folder, 'source', 'jdk-1', 'bin'), { recursive: true })
  await writeFile(join(folder, 'source', 'jdk-1', 'bin', 'java'), 'a java launcher')
  const archive = join(folder, 'jdk.tar.gz')
  const tar =
    process.platform === 'win32'
      ? join(Bun.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      : 'tar'
  await $`${tar} -czf ${archive} -C ${join(folder, 'source')} jdk-1`.quiet()
  await unpack(archive, join(folder, 'out', 'deeper'))
  expect(await readFile(join(folder, 'out', 'deeper', 'jdk-1', 'bin', 'java'), 'utf8')).toBe(
    'a java launcher',
  )
})

test("names the archive when it can't be unpacked", async () => {
  const folder = temporary('broken')
  const archive = join(folder, 'broken.tar.gz')
  await writeFile(archive, 'not an archive')
  await expect(unpack(archive, join(folder, 'out'))).rejects.toThrow('broken.tar.gz')
})
