import { $ } from 'bun'
import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdtempSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClientProfile } from './edits.ts'
import { newClient } from './install.ts'

const folder = () => mkdtempSync(join(tmpdir(), 'gtnh-client-new-'))
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')

// Windows' own tar reads drive-letter paths; Git's GNU tar, which can come first on PATH, reads `C:` as a host.
const tar =
  process.platform === 'win32'
    ? join(Bun.env.SystemRoot ?? 'C:\Windows', 'System32', 'tar.exe')
    : 'tar'

/** A .tar laid out like the pack's client download: one instance folder with a header-less instance.cfg. */
async function clientPack() {
  const source = folder()
  const instance = join(source, 'GT New Horizons 2.9.2')
  await mkdir(join(instance, '.minecraft', 'config'), { recursive: true })
  await writeFile(join(instance, 'instance.cfg'), 'InstanceType=OneSix\nname=GTNH 2.9.2\n')
  await writeFile(
    join(instance, '.minecraft', 'config', 'DreamCoreMod.properties'),
    'displayedModpackVersion=2.9.2\n',
  )
  const archive = join(source, 'client.tar')
  await $`${tar} -cf ${archive} -C ${source} ${'GT New Horizons 2.9.2'}`.quiet()
  return new Uint8Array(await Bun.file(archive).arrayBuffer()) as Uint8Array<ArrayBuffer>
}

function testProfile(archive: Uint8Array): ClientProfile {
  return {
    name: 'test-client',
    pack: {
      path: 'config/DreamCoreMod.properties',
      key: 'displayedModpackVersion',
      value: '2.9.2',
    },
    client: { url: 'https://example.test/Multi_mc_downloads/client.tar', sha256: hash(archive) },
    mods: [{ file: 'Mod-1.0.jar', sha256: hash('a mod'), url: 'https://example.test/Mod-1.0.jar' }],
    resourcePacks: [],
    enabledResourcePacks: [],
    shaderPacks: [],
    disabledMods: [],
    files: [],
    edits: [
      { kind: 'options', path: 'options.txt', create: true, values: { renderDistance: '12' } },
      {
        kind: 'json',
        path: 'config/angelica-options.json',
        create: true,
        values: { 'quality.biome_blend_radius': 2 },
      },
    ],
    instanceEdits: [
      { kind: 'ini', path: 'instance.cfg', section: 'General', values: { MaxMemAlloc: '8192' } },
    ],
    java: false,
  }
}

async function setup() {
  const archive = await clientPack()
  const root = folder()
  const files: Record<string, Uint8Array<ArrayBuffer> | string> = {
    'client.tar': archive,
    'Mod-1.0.jar': 'a mod',
  }
  const fetch = async (url: string) => {
    const body = files[url.split('/').at(-1)!]
    return body === undefined ? new Response('missing', { status: 404 }) : new Response(body)
  }
  return {
    profile: testProfile(archive),
    clients: join(root, 'clients'),
    instances: join(root, 'PrismLauncher', 'instances'),
    cacheDirectory: join(root, 'cache'),
    fetch,
    options: { fetch },
  }
}

test('makes a ready instance in the clients folder, linked into Prism, without starting the game', async () => {
  const context = await setup()
  const made = await newClient({ ...context, name: 'My GTNH' })
  const instance = join(context.clients, 'My GTNH')
  expect(made).toEqual({
    directory: instance,
    link: join(context.instances, 'My GTNH'),
    changes: 5,
  })
  // Prism sees the instance through the link.
  expect(lstatSync(made.link).isSymbolicLink()).toBe(true)
  expect(await readFile(join(made.link, 'instance.cfg'), 'utf8')).toBe(
    'InstanceType=OneSix\nname=My GTNH\nMaxMemAlloc=8192\n',
  )
  const game = join(instance, '.minecraft')
  expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe(
    'resourcePacks:[]\nrenderDistance:12\n',
  )
  expect(JSON.parse(await readFile(join(game, 'config', 'angelica-options.json'), 'utf8'))).toEqual(
    {
      quality: { biome_blend_radius: 2 },
    },
  )
  expect(await readFile(join(game, 'mods', 'Mod-1.0.jar'), 'utf8')).toBe('a mod')
  // No staging folder or backup is left behind.
  expect(await readdir(context.clients)).toEqual(['My GTNH'])
  expect(existsSync(join(game, '.profile-backups'))).toBe(false)
})

test('refuses a name in use, in the clients folder or in Prism, and a name that is a path', async () => {
  const context = await setup()
  await newClient({ ...context, name: 'gtnh' })
  await expect(newClient({ ...context, name: 'gtnh' })).rejects.toThrow('already exists')
  await mkdir(join(context.instances, 'prism-only'), { recursive: true })
  await expect(newClient({ ...context, name: 'prism-only' })).rejects.toThrow('already exists')
  await expect(newClient({ ...context, name: 'a/b' })).rejects.toThrow("can't be an instance name")
  await expect(newClient({ ...context, name: '.hidden' })).rejects.toThrow(
    "can't be an instance name",
  )
})

test('a profile without a client download, or a file that fails, leaves nothing behind', async () => {
  const context = await setup()
  const { client: _, ...noClient } = context.profile
  await expect(newClient({ ...context, profile: noClient, name: 'x' })).rejects.toThrow(
    'names no client download',
  )
  const missing = {
    ...context.profile,
    mods: [{ file: 'Gone.jar', sha256: hash('gone'), url: 'https://example.test/Gone.jar' }],
  }
  await expect(newClient({ ...context, profile: missing, name: 'x' })).rejects.toThrow('HTTP 404')
  expect(existsSync(join(context.instances, 'x'))).toBe(false)
  expect(existsSync(context.clients) ? await readdir(context.clients) : []).toEqual([])
})
