import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Profile } from './edits.ts'
import {
  apply,
  offlineId,
  plan,
  ProfileError,
  requireInstallation,
  type Target,
} from './profile.ts'

const jar = new TextEncoder().encode('a mod jar')
const served = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response(jar) })
afterAll(() => served.stop(true))

function testProfile(sha256 = createHash('sha256').update(jar).digest('hex')): Profile {
  return {
    name: 'test',
    pack: {
      path: 'config/DreamCoreMod.properties',
      key: 'displayedModpackVersion',
      value: '2.9.0',
    },
    server: { url: 'http://127.0.0.1:1/server.zip', sha256: '0'.repeat(64) },
    mods: [
      {
        file: 'Added-1.0.jar',
        sha256,
        url: `http://127.0.0.1:${served.port}/Added-1.0.jar`,
        replaces: /^Added-.*.jar$/,
      },
    ],
    disabledMods: [{ file: 'Old-1.0.jar' }],
    edits: [
      {
        kind: 'cfg',
        path: 'config/Mod.cfg',
        category: ['general'],
        key: 'enabled',
        value: 'false',
      },
      { kind: 'properties', path: 'server.properties', values: { difficulty: '1' } },
    ],
  }
}

async function installation(version = '2.9.0') {
  const directory = mkdtempSync(join(tmpdir(), 'gtnh-profile-'))
  await mkdir(join(directory, 'config'))
  await mkdir(join(directory, 'mods'))
  await writeFile(
    join(directory, 'config', 'DreamCoreMod.properties'),
    `#Generated\ndisplayedModpackVersion=${version}\n`,
  )
  await writeFile(join(directory, 'config', 'Mod.cfg'), 'general {\n    B:enabled=true\n}\n')
  await writeFile(join(directory, 'server.properties'), 'server-port=1\ndifficulty=3\n')
  await writeFile(join(directory, 'mods', 'Old-1.0.jar'), 'old')
  await writeFile(join(directory, 'mods', 'Added-0.9.jar'), 'an older version')
  const target: Target = { directory, label: directory }
  const cache = join(directory, 'cache')
  return { directory, target, cache }
}

test('applies a profile once, reports a match, and backs up what it replaced', async () => {
  const { directory, target, cache } = await installation()
  const options = { profile: testProfile() }
  await requireInstallation(target, options.profile)
  const changes = await plan(target, options, cache)
  expect(changes.map((change) => change.path)).toEqual([
    'mods/Added-1.0.jar',
    'mods/Added-0.9.jar',
    'mods/Old-1.0.jar',
    'config/Mod.cfg',
    'server.properties',
  ])
  const backup = await apply(target, changes)
  expect(backup).toBeDefined()
  expect(await readFile(join(directory, 'config', 'Mod.cfg'), 'utf8')).toBe(
    'general {\n    B:enabled=false\n}\n',
  )
  expect(await readFile(join(directory, 'server.properties'), 'utf8')).toBe(
    'server-port=1\ndifficulty=1\n',
  )
  expect(
    ['Added-1.0.jar', 'Added-0.9.jar.disabled', 'Old-1.0.jar.disabled'].map((file) =>
      existsSync(join(directory, 'mods', file)),
    ),
  ).toEqual([true, true, true])
  expect(await plan(target, options, cache)).toEqual([])
  expect(await apply(target, [])).toBeUndefined()

  // The backup holds every replaced file as it was, in the installation's layout.
  expect(await readFile(join(backup!, 'config', 'Mod.cfg'), 'utf8')).toBe(
    'general {\n    B:enabled=true\n}\n',
  )
  expect(await readFile(join(backup!, 'server.properties'), 'utf8')).toBe(
    'server-port=1\ndifficulty=3\n',
  )
  expect(existsSync(join(backup!, 'mods', 'Old-1.0.jar'))).toBe(true)
})

test('refuses a download whose hash differs and keeps nothing of it', async () => {
  const { directory, target, cache } = await installation()
  const options = { profile: testProfile('0'.repeat(64)) }
  const changes = await plan(target, options, cache)
  await expect(apply(target, changes)).rejects.toThrow(ProfileError)
  expect(existsSync(join(directory, 'mods', 'Added-1.0.jar'))).toBe(false)
  expect(existsSync(join(cache, 'mods', '0'.repeat(64), 'Added-1.0.jar'))).toBe(false)
})

test('refuses another pack version, a running server, and a key the pack does not have', async () => {
  const other = await installation('2.8.4')
  await expect(requireInstallation(other.target, testProfile())).rejects.toThrow(
    'is not GTNH 2.9.0',
  )

  const { directory, target, cache } = await installation()
  const listener = createServer().listen(0, '127.0.0.1')
  await new Promise((done) => listener.once('listening', done))
  const port = (listener.address() as { port: number }).port
  await writeFile(join(directory, 'server.properties'), `server-port=${port}\ndifficulty=3\n`)
  await expect(requireInstallation(target, testProfile())).rejects.toThrow('Stop it first')
  // A check only reads, so it works while the server runs.
  await requireInstallation(target, testProfile(), false)
  listener.close()

  await writeFile(join(directory, 'config', 'Mod.cfg'), 'general {\n    B:renamed=true\n}\n')
  await expect(plan(target, { profile: testProfile() }, cache)).rejects.toThrow('No key "enabled"')
})

test('puts an offline server in offline mode on 127.0.0.1 and gives its listed players their offline UUIDs', async () => {
  const { directory, target, cache } = await installation()
  const players = [{ uuid: '12bf0c29-e1bd-4903-9490-6e2ff9e38244', name: 'Player', level: 4 }]
  await writeFile(join(directory, 'ops.json'), JSON.stringify(players))
  await writeFile(
    join(directory, 'whitelist.json'),
    JSON.stringify(players.map(({ uuid, name }) => ({ uuid, name }))),
  )
  const options = { profile: testProfile() }

  // An online server keeps online mode and its lists.
  const production = await plan(target, options, cache)
  expect(production.map((change) => change.path)).not.toContain('ops.json')
  await apply(target, production)
  expect(await readFile(join(directory, 'server.properties'), 'utf8')).not.toContain('online-mode')

  const test = { ...target, offline: true }
  const changes = await plan(test, options, cache)
  expect(changes.map((change) => change.path).sort()).toEqual([
    'ops.json',
    'server.properties',
    'whitelist.json',
  ])
  await apply(test, changes)
  expect(await readFile(join(directory, 'server.properties'), 'utf8')).toBe(
    'server-port=1\ndifficulty=1\nonline-mode=false\nserver-ip=127.0.0.1\n',
  )
  const ops = JSON.parse(await readFile(join(directory, 'ops.json'), 'utf8'))
  expect(ops).toEqual([players[0], { ...players[0], uuid: offlineId('Player') }])
  expect(await plan(test, options, cache)).toEqual([])
})

test('gives a name the UUID offline-mode servers do', () => {
  // Minecraft's offline UUID for "Notch", a name-based (version 3) UUID of "OfflinePlayer:Notch".
  expect(offlineId('Notch')).toBe('b50ad385-829d-3141-a216-7e7d7539ba7f')
})
