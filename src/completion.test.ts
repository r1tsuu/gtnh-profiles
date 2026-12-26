import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { complete, completionScript } from './completion.ts'
import { run } from './cli.ts'

const env = {}

test('suggests commands, then their subcommands', async () => {
  expect(await complete([], '', env)).toEqual(['list', 'server', 'client', 'completion'])
  expect(await complete([], 'c', env)).toEqual(['client', 'completion'])
  expect(await complete(['server'], '', env)).toEqual(['new', 'start', 'check', 'apply'])
  expect(await complete(['client'], 'a', env)).toEqual(['apply'])
  expect(await complete(['completion'], 'z', env)).toEqual(['zsh'])
})

test('leaves the folder to the shell', async () => {
  expect(await complete(['server', 'new'], '', env)).toEqual([])
  expect(await complete(['server', 'new'], './my', env)).toEqual([])
  expect(await complete(['server', 'new', 'x', '--profiles'], '', env)).toEqual([])
})

test("suggests a command's own flags and the global ones, without those already given", async () => {
  expect(await complete(['server', 'start', 'x'], '--', env)).toEqual([
    '--memory',
    '--profiles',
    '--cache',
    '--help',
  ])
  expect(await complete(['server', 'new', 'x', '--port', '25565'], '--p', env)).toEqual([
    '--profile',
    '--profiles',
  ])
  expect(await complete(['client', 'launch', 'x'], '--', env)).toContain('--prism')
  expect(await complete(['client', 'launch', 'x'], '--', env)).not.toContain('--profile')
})

test('suggests the profile names of the right kind, filtered by what is typed', async () => {
  expect(await complete(['server', 'new', 'x', '--profile'], '', env)).toEqual([
    'gtnh-2.9.3-rtg-relaxed',
    'gtnh-2.9.2-rtg-relaxed',
  ])
  expect(await complete(['client', 'apply', 'x', '--profile'], 'gtnh-2.9.3', env)).toEqual([
    'gtnh-2.9.3-faithful-complementary',
  ])
  expect(await complete(['client', 'apply', 'x', '--profile'], 'gtnh-2.9.2', env)).toEqual([
    'gtnh-2.9.2-faithful-complementary',
  ])
  expect(await complete(['client', 'apply', 'x', '--profile'], 'other', env)).toEqual([])
  // The flag may come before the folder.
  expect(await complete(['server', 'new', '--profile'], 'gtnh', env)).toEqual([
    'gtnh-2.9.3-rtg-relaxed',
    'gtnh-2.9.2-rtg-relaxed',
  ])
})

test("includes your own profiles from --profiles or GTNH_PROFILES_DIR, and ignores a broken folder's errors", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'gtnh-completion-'))
  await mkdir(join(folder, 'servers'))
  await writeFile(
    join(folder, 'servers', 'mine.ts'),
    `export default { name: 'my-server', pack: { path: 'p', key: 'k', value: '2.9.2' }, server: {}, mods: [], disabledMods: [], edits: [] }\n`,
  )
  expect(
    await complete(['server', 'new', 'x', '--profiles', folder, '--profile'], 'my', env),
  ).toEqual(['my-server'])
  expect(
    await complete(['server', 'new', 'x', `--profiles=${folder}`, '--profile'], 'my', env),
  ).toEqual(['my-server'])
  expect(
    await complete(['server', 'new', 'x', '--profile'], 'my', { GTNH_PROFILES_DIR: folder }),
  ).toEqual(['my-server'])
  await writeFile(join(folder, 'servers', 'broken.ts'), 'export default {\n')
  expect(
    await complete(['server', 'new', 'x', '--profiles', folder, '--profile'], '', env),
  ).toEqual([])
})

test('completes the servers in the servers folder by name, and leaves paths and new servers to the shell', async () => {
  const servers = mkdtempSync(join(tmpdir(), 'gtnh-completion-servers-'))
  await mkdir(join(servers, 'survival'))
  await mkdir(join(servers, 'skyblock'))
  await writeFile(join(servers, 'notes.txt'), '')
  const withServers = { GTNH_PROFILES_SERVERS: servers }
  expect(await complete(['server', 'start'], '', withServers)).toEqual(['skyblock', 'survival'])
  expect(await complete(['server', 'apply'], 'su', withServers)).toEqual(['survival'])
  expect(await complete(['server', 'start'], './s', withServers)).toEqual([])
  expect(await complete(['server', 'new'], 's', withServers)).toEqual([])
  expect(await complete(['client', 'apply'], 's', withServers)).toEqual([])
})

test('completes instance names from the clients folder and Prism, spaces included', async () => {
  const clients = mkdtempSync(join(tmpdir(), 'gtnh-completion-clients-'))
  const appData = mkdtempSync(join(tmpdir(), 'gtnh-completion-appdata-'))
  await mkdir(join(clients, 'My GTNH'))
  await mkdir(join(clients, '.half-made.installing'))
  await mkdir(join(appData, 'PrismLauncher', 'instances', 'gtnh'), { recursive: true })
  const withClients = { GTNH_PROFILES_CLIENTS: clients, APPDATA: appData, XDG_DATA_HOME: appData }
  const names = await complete(['client', 'launch'], '', withClients)
  expect(names).toContain('My GTNH')
  expect(names).not.toContain('.half-made.installing')
  if (process.platform !== 'darwin') expect(names).toEqual(['My GTNH', 'gtnh'])
  expect(await complete(['client', 'new'], '', withClients)).toEqual([])
})

test('suggests usual values for --memory', async () => {
  expect(await complete(['server', 'start', 'x', '--memory'], '1', env)).toEqual([
    '10G',
    '12G',
    '16G',
  ])
})

test('prints a script for each shell, wired to gtnhp complete for both command names', async () => {
  for (const shell of ['powershell', 'zsh', 'bash']) {
    const script = completionScript(shell)!
    expect(script).toContain('gtnhp complete ":')
    expect(script).toContain('gtnh-profiles')
  }
  expect(completionScript('fish')).toBeUndefined()
  expect(await run(['completion', 'fish'])).toBe(2)
})
