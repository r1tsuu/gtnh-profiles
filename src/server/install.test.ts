import { $ } from 'bun'
import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Profile } from './edits.ts'
import {
  acceptEula,
  readState,
  serverArchive,
  serverCommand,
  setServerProperties,
  stateFile,
  unpackServer,
  writeState,
} from './install.ts'

const folder = () => mkdtempSync(join(tmpdir(), 'gtnh-install-'))

// Windows' own tar reads drive-letter paths; Git's GNU tar, which can come first on PATH, reads `C:` as a host.
const tar =
  process.platform === 'win32'
    ? join(Bun.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar'

/** A .tar standing in for the pack's server archive. */
async function serverPack() {
  const source = folder()
  await mkdir(join(source, 'pack', 'config'), { recursive: true })
  await writeFile(
    join(source, 'pack', 'server.properties'),
    'server-port=25565\nlevel-name=World\n',
  )
  await writeFile(join(source, 'pack', 'eula.txt'), '#By changing the setting below\neula=false\n')
  await writeFile(
    join(source, 'pack', 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.2\n',
  )
  const archive = join(source, 'server.tar')
  await $`${tar} -cf ${archive} -C ${join(source, 'pack')} .`.quiet()
  return archive
}

test('server.properties keys are set in place or added', () => {
  expect(setServerProperties('a=1\nb=2', { b: '3', c: '4' })).toBe('a=1\nb=3\nc=4\n')
})

test('accepting the EULA changes eula=false, or adds it', async () => {
  const directory = folder()
  await acceptEula(directory)
  expect(await readFile(join(directory, 'eula.txt'), 'utf8')).toBe('\neula=true\n')
  await writeFile(join(directory, 'eula.txt'), '#comment\neula=false\n')
  await acceptEula(directory)
  expect(await readFile(join(directory, 'eula.txt'), 'utf8')).toBe('#comment\neula=true\n')
})

test('unpacks a server into a new folder with its port, world and EULA, and leaves no staging folder', async () => {
  const archive = await serverPack()
  const parent = folder()
  const destination = join(parent, 'server')
  await unpackServer(archive, destination, { 'server-port': '25600', 'level-name': 'Home' })
  expect(await readFile(join(destination, 'server.properties'), 'utf8')).toBe(
    'server-port=25600\nlevel-name=Home\n',
  )
  expect(await readFile(join(destination, 'eula.txt'), 'utf8')).toContain('eula=true')
  expect(existsSync(join(destination, 'config', 'DreamCoreMod.properties'))).toBe(true)
  expect(await readdir(parent)).toEqual(['server'])
})

test('refuses to unpack over a folder that holds anything, but takes an empty one', async () => {
  const archive = await serverPack()
  const destination = folder()
  await writeFile(join(destination, 'world.dat'), 'precious')
  await expect(unpackServer(archive, destination, {})).rejects.toThrow('is not empty')
  expect(await readFile(join(destination, 'world.dat'), 'utf8')).toBe('precious')
  const empty = folder()
  await unpackServer(archive, empty, {})
  expect(existsSync(join(empty, 'server.properties'))).toBe(true)
})

test("downloads the pack's server archive into the cache by its hash", async () => {
  const bytes = 'a server archive'
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const profile = {
    server: { url: 'https://example.test/ServerPacks/Server.zip', sha256 },
  } as Profile
  const cache = folder()
  const archive = await serverArchive(profile, cache, async () => new Response(bytes))
  expect(archive).toBe(join(cache, 'servers', sha256, 'Server.zip'))
  expect(await readFile(archive, 'utf8')).toBe(bytes)
})

test("the server runs as the pack's start script runs it, with the chosen heap", () => {
  const command = serverCommand('/cache', '8G')
  expect(command.slice(1)).toEqual([
    '-Xms8G',
    '-Xmx8G',
    '-Dfml.readTimeout=180',
    '-Duser.language=en',
    '@java9args.txt',
    '-jar',
    'lwjgl3ify-forgePatches.jar',
    'nogui',
  ])
  expect(serverCommand('/cache', '6G', ['--world', 'W']).slice(-2)).toEqual(['--world', 'W'])
})

test("a server's folder remembers its profile, heap and offline mode", async () => {
  const directory = folder()
  expect(await readState(directory)).toBeUndefined()
  await writeState(directory, { profile: 'p', memory: '6G', offline: true })
  expect(await readState(directory)).toEqual({ profile: 'p', memory: '6G', offline: true })
  await writeFile(stateFile(directory), '{"profile": "p"}')
  await expect(readState(directory)).rejects.toThrow('needs "profile" and "memory"')
})
