import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { existsSync, mkdtempSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { clientFolder, memorySize, port, run, serverFolder } from './cli.ts'
import { defaultServersDirectory, repository } from './files.ts'

let output: string[] = []
let spies: { mockRestore: () => void }[] = []
beforeEach(() => {
  output = []
  const capture = (...items: unknown[]) => void output.push(items.join(' '))
  spies = [
    spyOn(console, 'log').mockImplementation(capture),
    spyOn(console, 'error').mockImplementation(capture),
  ]
})
afterEach(() => {
  for (const spy of spies) spy.mockRestore()
})

const folder = () => mkdtempSync(join(tmpdir(), 'gtnh-cli-'))

/** A user's profiles folder with a server profile that sets difficulty, and a client profile that sets render distance. */
async function profiles() {
  const directory = folder()
  await mkdir(join(directory, 'servers'))
  await mkdir(join(directory, 'clients'))
  const pack = `{ path: 'config/DreamCoreMod.properties', key: 'displayedModpackVersion', value: '2.9.2' }`
  await writeFile(
    join(directory, 'servers', 'easy.ts'),
    `export default { name: 'easy', pack: ${pack}, server: { url: 'https://x/s.zip', sha256: '' }, mods: [], disabledMods: [], edits: [{ kind: 'properties', path: 'server.properties', values: { difficulty: '1' } }] }\n`,
  )
  await writeFile(
    join(directory, 'clients', 'far.ts'),
    `export default { name: 'far', pack: ${pack}, mods: [], resourcePacks: [], enabledResourcePacks: [], shaderPacks: [], disabledMods: [], files: [], edits: [{ kind: 'options', path: 'options.txt', values: { renderDistance: '16' } }], instanceEdits: [] }\n`,
  )
  return directory
}

async function installation() {
  const directory = folder()
  await mkdir(join(directory, 'config'))
  await writeFile(
    join(directory, 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.2\n',
  )
  // Port 1 is never listening, so the server counts as stopped.
  await writeFile(join(directory, 'server.properties'), 'server-port=1\ndifficulty=3\n')
  return directory
}

test('help, unknown commands and bad flags', async () => {
  expect(await run(['--help'])).toBe(0)
  expect(output.join('\n')).toContain('server new [name or folder]')
  expect(await run([])).toBe(2)
  expect(await run(['server', 'explode', 'x'])).toBe(2)
  expect(await run(['server', 'check', 'x', '--bogus'])).toBe(2)
  expect(memorySize('8g')).toBe('8G')
  expect(() => memorySize('lots')).toThrow('--memory')
  expect(port('25565')).toBe(25565)
  expect(() => port('70000')).toThrow('--port')
})

test('list shows built-in profiles and your own', async () => {
  expect(await run(['list', '--profiles', await profiles()])).toBe(0)
  const text = output.join('\n')
  expect(text).toContain('gtnh-2.9.2-rtg-relaxed  (GTNH 2.9.2)')
  expect(text).toContain('gtnh-2.9.2-faithful-complementary  (GTNH 2.9.2)')
  expect(text).toContain('easy  (GTNH 2.9.2)')
  expect(text).toContain('far  (GTNH 2.9.2)')
})

test('server check and apply take --profile once, then remember it', async () => {
  const mine = await profiles()
  const server = await installation()
  const cache = folder()
  expect(await run(['server', 'check', server, '--profiles', mine, '--cache', cache])).toBe(2)
  expect(output.at(-1)).toContain('Pass --profile')
  expect(
    await run([
      'server',
      'check',
      server,
      '--profile',
      'easy',
      '--profiles',
      mine,
      '--cache',
      cache,
    ]),
  ).toBe(1)
  expect(output).toContain('server.properties: difficulty = 1')
  expect(
    await run([
      'server',
      'apply',
      server,
      '--profile',
      'easy',
      '--profiles',
      mine,
      '--cache',
      cache,
    ]),
  ).toBe(0)
  expect(await readFile(join(server, 'server.properties'), 'utf8')).toBe(
    'server-port=1\ndifficulty=1\n',
  )
  expect(JSON.parse(await readFile(join(server, 'gtnh-profile.json'), 'utf8'))).toEqual({
    profile: 'easy',
    memory: '6G',
  })
  expect(await run(['server', 'check', server, '--profiles', mine, '--cache', cache])).toBe(0)
  expect(output.at(-1)).toContain('matches easy')
})

test("a server of another pack version is refused, and a missing folder isn't a server", async () => {
  const server = await installation()
  await writeFile(
    join(server, 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.0\n',
  )
  expect(await run(['server', 'check', server, '--profile', 'gtnh-2.9.2-rtg-relaxed'])).toBe(2)
  expect(output.at(-1)).toContain('is not GTNH 2.9.2')
  expect(await run(['server', 'start', join(server, 'missing')])).toBe(2)
  expect(await run(['server', 'new', join(server, 'new')])).toBe(2)
  expect(output.at(-1)).toContain('needs --profile')
})

test('a missing folder, an extra argument and an unknown subcommand each say what is wrong', async () => {
  expect(await run(['server', 'start'])).toBe(2)
  expect(output.at(-1)).toBe('server start needs a folder: gtnhp server start <folder>')
  expect(await run(['client', 'launch'])).toBe(2)
  expect(output.at(-1)).toBe('client launch needs an instance: gtnhp client launch <instance>')
  expect(await run(['server', 'check', 'C:\a', 'b'])).toBe(2)
  expect(output.at(-1)).toBe('Unexpected b. Quote a folder that has spaces in it.')
  expect(await run(['server', 'explode', 'x'])).toBe(2)
  expect(output.at(-1)).toBe('Unknown server command explode. Use one of: new, start, check, apply')
})

test('client apply on a game folder remembers the profile there', async () => {
  const mine = await profiles()
  const game = folder()
  await mkdir(join(game, 'config'))
  await writeFile(
    join(game, 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.2\n',
  )
  await writeFile(join(game, 'options.txt'), 'renderDistance:8\n')
  const flags = ['--profiles', mine, '--cache', folder()]
  expect(await run(['client', 'check', game, ...flags])).toBe(2)
  expect(await run(['client', 'apply', game, '--profile', 'far', ...flags])).toBe(0)
  expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe(
    'renderDistance:16\nresourcePacks:[]\n',
  )
  expect(existsSync(join(game, 'gtnh-profile.json'))).toBe(true)
  expect(await run(['client', 'check', game, ...flags])).toBe(0)
})

test('client launch needs a Prism instance', async () => {
  expect(await run(['client', 'launch', folder(), '--prism', 'prismlauncher'])).toBe(2)
  expect(output.at(-1)).toContain('not a Prism instance')
})

test('server new defaults to the servers folder, named after the profile or the name given', () => {
  const servers = folder()
  expect(serverFolder(undefined, 'new', 'gtnh-2.9.2-rtg-relaxed', servers)).toBe(
    join(servers, 'gtnh-2.9.2-rtg-relaxed'),
  )
  expect(serverFolder('survival', 'new', 'p', servers)).toBe(join(servers, 'survival'))
  expect(serverFolder('./survival', 'new', 'p', servers)).toBe(resolve('survival'))
  expect(serverFolder(join(servers, 'x'), 'new', 'p', servers)).toBe(join(servers, 'x'))
  expect(() => serverFolder(undefined, 'start', undefined, servers)).toThrow('needs a folder')
})

test('other server commands take the name of a server in the servers folder, or a path', async () => {
  const servers = folder()
  await mkdir(join(servers, 'survival'))
  expect(serverFolder('survival', 'start', undefined, servers)).toBe(join(servers, 'survival'))
  // A name that isn't in the servers folder is a folder here.
  expect(serverFolder('elsewhere', 'start', undefined, servers)).toBe(resolve('elsewhere'))
})

describe('with a servers folder', () => {
  let servers = ''
  beforeEach(() => {
    servers = folder()
    process.env.GTNH_PROFILES_SERVERS = servers
  })
  afterEach(() => {
    delete process.env.GTNH_PROFILES_SERVERS
  })

  test('server check finds a server by name and names it in its hint', async () => {
    const mine = await profiles()
    const server = await installation()
    await rename(server, join(servers, 'survival'))
    expect(
      await run([
        'server',
        'check',
        'survival',
        '--profile',
        'easy',
        '--profiles',
        mine,
        '--cache',
        folder(),
      ]),
    ).toBe(1)
    expect(output.at(-1)).toEndWith('Apply with: gtnhp server apply survival')
  })

  test('server new with no folder refuses, before downloading, when its default folder holds a server', async () => {
    await mkdir(join(servers, 'gtnh-2.9.2-rtg-relaxed'))
    await writeFile(join(servers, 'gtnh-2.9.2-rtg-relaxed', 'server.properties'), '')
    expect(await run(['server', 'new', '--profile', 'gtnh-2.9.2-rtg-relaxed'])).toBe(2)
    expect(output.at(-1)).toContain('already holds a server. Give the new one a name or folder')
  })
})

test('the servers folder and the cache are git-ignored', async () => {
  const ignored = await readFile(join(repository, '.gitignore'), 'utf8')
  expect(ignored).toMatch(/^\/servers\/$/m)
  expect(ignored).toMatch(/^\/\.cache\/$/m)
  expect(defaultServersDirectory({})).toBe(join(repository, 'servers'))
})

test('client commands take an instance name from the clients folder, then from Prism, else a path', async () => {
  const clients = folder()
  const instances = folder()
  await mkdir(join(clients, 'My GTNH'))
  await mkdir(join(instances, 'gtnh'))
  expect(clientFolder('My GTNH', clients, instances)).toBe(join(clients, 'My GTNH'))
  expect(clientFolder('gtnh', clients, instances)).toBe(join(instances, 'gtnh'))
  expect(clientFolder('missing', clients, instances)).toBe(resolve('missing'))
  expect(clientFolder(join(instances, 'gtnh'), clients, instances)).toBe(join(instances, 'gtnh'))
})

test('client new takes a name, not a path, and needs a profile', async () => {
  expect(
    await run([
      'client',
      'new',
      'C:/somewhere/x',
      '--profile',
      'gtnh-2.9.2-faithful-complementary',
    ]),
  ).toBe(2)
  expect(output.at(-1)).toContain('takes an instance name, not a path')
  expect(await run(['client', 'new'])).toBe(2)
  expect(output.at(-1)).toBe('client new needs --profile <name>')
})
