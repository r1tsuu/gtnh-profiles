import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jdkHome, jdkToolPath } from '../jdks.ts'
import type { ClientProfile } from './edits.ts'
import {
  apply,
  plan,
  prefetch,
  ProfileError,
  requireInstallation,
  clientJdk,
  resolveTarget,
} from './profile.ts'

const hash = (text: string) => createHash('sha256').update(text).digest('hex')

function testProfile(): ClientProfile {
  return {
    name: 'test',
    pack: {
      path: 'config/DreamCoreMod.properties',
      key: 'displayedModpackVersion',
      value: '2.9.0',
    },
    mods: [{ file: 'Local-1.0.jar', sha256: hash('a local mod') }],
    resourcePacks: [
      { file: 'Base.zip', sha256: hash('base pack'), url: 'https://example.test/Base.zip' },
      {
        file: 'With Space.zip',
        sha256: hash('spaced pack'),
        url: 'https://example.test/With Space.zip',
      },
    ],
    enabledResourcePacks: ['Base.zip', 'With Space.zip'],
    shaderPacks: [
      { file: 'Shader.zip', sha256: hash('a shader'), url: 'https://example.test/Shader.zip' },
    ],
    shaderPack: 'Shader.zip',
    disabledMods: [{ file: 'darkerer-1.1.0.jar' }],
    files: [{ path: 'config/Hud/Hud.xml', content: '<config/>\n' }],
    edits: [
      { kind: 'options', path: 'options.txt', values: { renderDistance: '12' } },
      {
        kind: 'properties',
        path: 'shaderpacks/Shader.zip.txt',
        create: true,
        values: { shadowDistance: '128.0' },
      },
    ],
    instanceEdits: [
      { kind: 'ini', path: 'instance.cfg', section: 'General', values: { MaxMemAlloc: '8192' } },
    ],
    // Tests of the JDK set it themselves.
    java: false,
  }
}

/** A Prism instance with a game folder, and a cache beside it. */
async function instance() {
  const root = mkdtempSync(join(tmpdir(), 'gtnh-client-profile-'))
  const folder = join(root, 'instances', 'gtnh')
  const game = join(folder, '.minecraft')
  await mkdir(join(game, 'config'), { recursive: true })
  await mkdir(join(game, 'mods'))
  await writeFile(join(folder, 'instance.cfg'), '[General]\nMaxMemAlloc=6144\n')
  await writeFile(
    join(game, 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.0\n',
  )
  await writeFile(join(game, 'options.txt'), 'renderDistance:8\nresourcePacks:[]\n')
  await writeFile(join(game, 'mods', 'darkerer-1.1.0.jar'), 'darkerer')
  const cache = join(root, 'cache')
  return { root, folder, game, cache }
}

const downloads = (files: Record<string, string>) => async (url: string) => {
  const name = decodeURIComponent(url.split('/').at(-1)!)
  return name in files ? new Response(files[name]) : new Response('missing', { status: 404 })
}
const served = downloads({
  'Base.zip': 'base pack',
  'With Space.zip': 'spaced pack',
  'Shader.zip': 'a shader',
})

test('a fresh instance gets every file and edit, and then matches', async () => {
  const { root, game, cache, folder } = await instance()
  const target = resolveTarget(folder)
  await requireInstallation(target, testProfile())
  await writeFile(join(root, 'Local-1.0.jar'), 'a local mod')
  const options = { files: root, fetch: served }
  const changes = await plan(target, testProfile(), options, cache)
  expect(changes.map((change) => change.path)).toEqual([
    'mods/Local-1.0.jar',
    'resourcepacks/Base.zip',
    'resourcepacks/With Space.zip',
    'shaderpacks/Shader.zip',
    'mods/darkerer-1.1.0.jar',
    'config/Hud/Hud.xml',
    'options.txt',
    'config/shaders.properties',
    'shaderpacks/Shader.zip.txt',
    '../instance.cfg',
  ])
  await prefetch(testProfile(), options, cache, changes)
  const backup = await apply(target, changes)
  expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe(
    `renderDistance:12\nresourcePacks:["Base.zip","With Space.zip"]\n`,
  )
  expect(await readFile(join(game, 'config', 'shaders.properties'), 'utf8')).toBe(
    'enableShaders=true\nshaderPack=Shader.zip\n',
  )
  expect(existsSync(join(game, 'mods', 'darkerer-1.1.0.jar.disabled'))).toBe(true)
  expect(await readFile(join(game, 'config', 'Hud', 'Hud.xml'), 'utf8')).toBe('<config/>\n')
  expect(await readFile(join(target.instance!, 'instance.cfg'), 'utf8')).toBe(
    '[General]\nMaxMemAlloc=8192\n',
  )
  expect(await readFile(join(backup!, 'options.txt'), 'utf8')).toBe(
    'renderDistance:8\nresourcePacks:[]\n',
  )
  expect(await readFile(join(backup!, 'instance', 'instance.cfg'), 'utf8')).toBe(
    '[General]\nMaxMemAlloc=6144\n',
  )
  expect(await plan(target, testProfile(), options, cache)).toEqual([])
})

test('a file with the wrong hash is replaced, and a download with the wrong hash is refused', async () => {
  const { game, cache, folder } = await instance()
  await mkdir(join(game, 'resourcepacks'))
  await writeFile(join(game, 'resourcepacks', 'Base.zip'), 'an older base pack')
  const target = resolveTarget(folder)
  const profile = { ...testProfile(), mods: [] }
  const changes = await plan(target, profile, { fetch: served }, cache)
  expect(changes.find((change) => change.path === 'resourcepacks/Base.zip')?.description).toBe(
    'replace a file whose hash differs',
  )
  const tampered = downloads({
    'Base.zip': 'not the base pack',
    'With Space.zip': 'spaced pack',
    'Shader.zip': 'a shader',
  })
  expect(prefetch(profile, { fetch: tampered }, cache, changes)).rejects.toThrow(/has SHA-256/)
})

test('a file with no download comes from --files, checked by hash, or stops apply before it changes anything', async () => {
  const { root, game, cache, folder } = await instance()
  const target = resolveTarget(folder)
  const changes = await plan(target, testProfile(), { fetch: served }, cache)
  expect(prefetch(testProfile(), { fetch: served }, cache, changes)).rejects.toThrow(
    /no public download.*--files/,
  )
  await writeFile(join(root, 'Local-1.0.jar'), 'a changed local mod')
  expect(prefetch(testProfile(), { files: root, fetch: served }, cache, changes)).rejects.toThrow(
    /has SHA-256/,
  )
  expect(await readdir(join(game, 'mods'))).toEqual(['darkerer-1.1.0.jar'])
})

test("a profile's Java points Prism at the servers' pinned JDK, and a missing JDK is downloaded first", async () => {
  const { cache, folder } = await instance()
  const target = resolveTarget(folder)
  const profile = { ...testProfile(), mods: [], java: 'java25' as const }
  const home = jdkHome(cache, 'java25')
  if (!home) {
    expect(plan(target, profile, { fetch: served }, cache)).rejects.toThrow(/no pinned java25/)
    return
  }
  const changes = await plan(target, profile, { fetch: served }, cache)
  const java = jdkToolPath(
    cache,
    process.platform === 'win32' ? 'javaw' : 'java',
    'java25',
  ).replaceAll('\\', '/')
  const download = changes.findIndex(
    (change) => change.description === 'download the pinned java25',
  )
  const instanceCfg = changes.findIndex((change) => change.path === '../instance.cfg')
  expect(download).toBeGreaterThanOrEqual(0)
  expect(download).toBeLessThan(instanceCfg)
  expect(changes[instanceCfg]!.description).toContain(
    `OverrideJavaLocation = true, JavaPath = ${java}`,
  )
})

test('another pack version is refused', async () => {
  const { game, cache, folder } = await instance()
  await writeFile(
    join(game, 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.8.4\n',
  )
  expect(requireInstallation(resolveTarget(folder), testProfile())).rejects.toThrow(
    /is not GTNH 2.9.0/,
  )
})

test('a bare game folder gets the game edits, and an added mod disables its other versions', async () => {
  const { game, cache } = await instance()
  await writeFile(join(game, 'mods', 'Local-0.9.jar'), 'an older local mod')
  const target = resolveTarget(game)
  expect(target.instance).toBeUndefined()
  const profile = {
    ...testProfile(),
    mods: [{ ...testProfile().mods[0]!, replaces: /^Local-.*\.jar$/ }],
  }
  const changes = await plan(target, profile, { fetch: served }, cache)
  expect(changes.find((change) => change.path === 'mods/Local-0.9.jar')?.description).toBe(
    'disable, replaced by Local-1.0.jar',
  )
  expect(changes.some((change) => change.path.startsWith('../'))).toBe(false)
})

test('settings files the game writes on its first start are made when their edits may create them', async () => {
  const { game, cache, folder } = await instance()
  await rm(join(game, 'options.txt'))
  const target = resolveTarget(folder)
  const profile: ClientProfile = {
    ...testProfile(),
    mods: [],
    edits: [
      {
        kind: 'options' as const,
        path: 'options.txt',
        create: true,
        values: { renderDistance: '12' },
      },
      { kind: 'json' as const, path: 'config/x.json', create: true, values: { 'a.b': 2 } },
    ],
  }
  const changes = await plan(target, profile, { fetch: served }, cache)
  await prefetch(profile, { fetch: served }, cache, changes)
  await apply(target, changes)
  expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe(
    'resourcePacks:["Base.zip","With Space.zip"]\nrenderDistance:12\n',
  )
  expect(JSON.parse(await readFile(join(game, 'config', 'x.json'), 'utf8'))).toEqual({
    a: { b: 2 },
  })
  // Without create, a missing file still means the game hasn't written its settings yet.
  const strict: ClientProfile = {
    ...profile,
    edits: [{ kind: 'json' as const, path: 'config/y.json', values: { a: 1 } }],
  }
  await expect(plan(target, strict, { fetch: served }, cache)).rejects.toThrow(
    'Start the game once',
  )
})

test("an instance runs on this tool's pinned Java 25 unless its profile says otherwise", async () => {
  const { cache, folder } = await instance()
  const target = resolveTarget(folder)
  const { java: _, ...unset } = { ...testProfile(), mods: [] }
  const pinned = jdkHome(cache, 'java25')
  expect(clientJdk(unset, cache)).toBe(pinned ? 'java25' : false)
  expect(clientJdk({ ...unset, java: false }, cache)).toBe(false)
  const changes = await plan(target, unset, { fetch: served }, cache)
  const instanceCfg = changes.find((change) => change.path === '../instance.cfg')!
  if (pinned) expect(instanceCfg.description).toContain('JavaPath = ')
  else expect(instanceCfg.description).not.toContain('JavaPath')
})
