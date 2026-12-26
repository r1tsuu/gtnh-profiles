import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { allProfiles, builtInClients, builtInServers, findProfile } from './profiles.ts'

const hex = /^[0-9a-f]{64}$/

test('every built-in server profile names its pack, a hashed server download and hashed mods', () => {
  for (const profile of builtInServers) {
    expect(profile.name).toStartWith(`gtnh-${profile.pack.value}-`)
    expect(profile.server.url).toStartWith('https://downloads.gtnewhorizons.com/ServerPacks/')
    expect(profile.server.url).toContain(`_${profile.pack.value}_`)
    expect(profile.server.sha256).toMatch(hex)
    for (const mod of profile.mods) {
      expect(mod.sha256).toMatch(hex)
      expect(mod.url).toStartWith('https://')
      expect(mod.url).toEndWith(mod.file)
    }
  }
})

test('every built-in client profile enables and loads only packs it lists', () => {
  for (const profile of builtInClients) {
    expect(profile.name).toStartWith(`gtnh-${profile.pack.value}-`)
    const listed = profile.resourcePacks.map((pack) => pack.file)
    for (const file of profile.enabledResourcePacks) expect(listed).toContain(file)
    if (profile.shaderPack)
      expect(profile.shaderPacks.map((pack) => pack.file)).toContain(profile.shaderPack)
    for (const pack of [...profile.mods, ...profile.resourcePacks, ...profile.shaderPacks]) {
      expect(pack.sha256).toMatch(hex)
      // A file with no download says where it came from.
      expect(pack.url ?? pack.source).toBeDefined()
    }
  }
})

test('the built-in profiles follow the 2.9.3 and 2.9.2 packs: their version keys, servers, and disabled jars', async () => {
  const server293 = await findProfile('servers', 'gtnh-2.9.3-rtg-relaxed')
  expect(server293.pack.value).toBe('2.9.3')
  expect(server293.server.url).toContain('GT_New_Horizons_2.9.3_Server')
  expect(server293.disabledMods).toEqual([
    { file: 'RWG-alpha-1.5.3.jar' },
    { file: 'rwg2-2.0.10.jar' },
    { file: 'darkerer-1.1.0.jar' },
  ])
  expect(server293.mods.map((mod) => mod.file)).toContain('worldedit-1.0.2.jar')

  const client293 = await findProfile('clients', 'gtnh-2.9.3-faithful-complementary')
  expect(client293.pack.value).toBe('2.9.3')
  expect(client293.disabledMods).toEqual([{ file: 'darkerer-1.1.0.jar' }])
  const journeymap = client293.mods.find(
    (mod) => mod.file === 'journeymap-1.7.10-5.2.24-unlimited.jar',
  )
  expect(journeymap?.replaces?.test('journeymap-1.7.10-5.2.24-fairplay.jar')).toBe(true)

  const server = await findProfile('servers', 'gtnh-2.9.2-rtg-relaxed')
  expect(server.pack.value).toBe('2.9.2')
  expect(server.server.url).toContain('GT_New_Horizons_2.9.2_Server')
  expect(server.disabledMods).toEqual([{ file: 'RWG-alpha-1.5.3.jar' }, { file: 'rwg2-2.0.9.jar' }])
  expect(server.mods.map((mod) => mod.file)).toContain('worldedit-1.0.2.jar')

  const client = await findProfile('clients', 'gtnh-2.9.2-faithful-complementary')
  expect(client.pack.value).toBe('2.9.2')
  const worldedit = client.mods.find((mod) => mod.file === 'worldedit-1.0.2.jar')
  // Replaces an older WorldEdit already in the instance.
  expect(worldedit?.replaces?.test('worldedit-1.0.1.jar')).toBe(true)
})

/** A user's profiles folder with one server profile, one client profile, and a helper that is not a profile. */
async function userFolder(serverName = 'my-server') {
  const folder = mkdtempSync(join(tmpdir(), 'gtnh-user-profiles-'))
  await mkdir(join(folder, 'servers'))
  await mkdir(join(folder, 'clients'))
  await writeFile(
    join(folder, 'servers', 'mine.ts'),
    `export default { name: '${serverName}', pack: { path: 'p', key: 'k', value: '2.9.2' }, server: { url: 'https://x', sha256: '' }, mods: [], disabledMods: [], edits: [] }\n`,
  )
  await writeFile(
    join(folder, 'clients', 'mine.ts'),
    `export default { name: 'my-client', pack: { path: 'p', key: 'k', value: '2.9.2' }, mods: [], resourcePacks: [], enabledResourcePacks: [], shaderPacks: [], disabledMods: [], files: [], edits: [], instanceEdits: [] }\n`,
  )
  await writeFile(join(folder, 'clients', 'helper.ts'), `export default '<config/>'\n`)
  return folder
}

test("a user's folder adds its profiles after the built-in ones and skips helpers", async () => {
  const folder = await userFolder()
  const servers = await allProfiles('servers', folder)
  expect(servers.map((profile) => profile.name)).toEqual([
    ...builtInServers.map((profile) => profile.name),
    'my-server',
  ])
  expect((await findProfile('clients', 'my-client', folder)).name).toBe('my-client')
  expect((await allProfiles('clients', folder)).length).toBe(builtInClients.length + 1)
})

test('an unknown name lists the known ones, and a reused name is refused', async () => {
  await expect(findProfile('servers', 'nope')).rejects.toThrow(
    /Known: gtnh-2\.9\.3-rtg-relaxed, gtnh-2\.9\.2-rtg-relaxed/,
  )
  const folder = await userFolder('gtnh-2.9.2-rtg-relaxed')
  await expect(allProfiles('servers', folder)).rejects.toThrow(/Two server profiles/)
})
