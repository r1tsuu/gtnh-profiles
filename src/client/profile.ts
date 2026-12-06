// Checks a player's Prism instance, or a bare game folder, against a client profile, and applies the profile to it.
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { download, type Fetch, sha256 } from '../files.ts'
import { installJdk, type Jdk, jdkHome, jdkToolPath } from '../jdks.ts'
import {
  applyEdit,
  type ClientEdit,
  type ClientProfile,
  describeEdit,
  type Pack,
  ProfileError,
  resourcePacksValue,
} from './edits.ts'

export { ProfileError }

/** What a profile is applied to: a game folder, and the Prism instance around it when there is one. */
export interface Target {
  label: string
  game: string
  /** The Prism instance folder, holding `instance.cfg`. A bare game folder has none. */
  instance?: string
}

export interface Change {
  path: string
  description: string
  apply: () => Promise<void>
}

export interface Options {
  /** A folder of mod jars and packs to take before the cache and the download, such as packs with no public link. */
  files?: string
  /** Fetches a download. Tests replace it. */
  fetch?: Fetch
}

/** The game folder inside a Prism instance: `.minecraft`, or `minecraft` in older instances. */
export function gameFolder(instance: string) {
  for (const name of ['.minecraft', 'minecraft'])
    if (existsSync(join(instance, name))) return join(instance, name)
  throw new ProfileError(`${instance} has no .minecraft folder`)
}

/** A folder: a Prism instance, the one holding `instance.cfg`, or a game folder. */
export function resolveTarget(argument: string): Target {
  const folder = resolve(argument)
  if (!existsSync(folder)) throw new ProfileError(`${argument} is not a folder`)
  const instance = existsSync(join(folder, 'instance.cfg')) ? folder : undefined
  return {
    label: folder,
    game: instance ? gameFolder(instance) : folder,
    ...(instance ? { instance } : {}),
  }
}

/** Refuses a game folder of another pack version. */
export async function requireInstallation(target: Target, profile: ClientProfile) {
  const { path, key, value } = profile.pack
  const file = join(target.game, path)
  if (!existsSync(file))
    throw new ProfileError(
      `${path} is missing in ${target.label}. Start the game once, then run this again.`,
    )
  const found = new RegExp(`^${key}=(.*)$`, 'm').exec(await readFile(file, 'utf8'))?.[1]?.trim()
  if (found !== value)
    throw new ProfileError(
      `${target.label} is not GTNH ${value}: ${path} has ${key}=${found ?? 'nothing'}`,
    )
}

/** A file the profile names: from `--files`, else the cache, else its download, always checked by hash. */
async function fetchFile(file: Pack, options: Options, cacheDirectory: string) {
  if (options.files) {
    const local = join(options.files, file.file)
    if (existsSync(local)) {
      const actual = await sha256(local)
      if (actual !== file.sha256)
        throw new ProfileError(
          `${local} has SHA-256 ${actual}, but the profile expects ${file.sha256}`,
        )
      return local
    }
  }
  const cached = join(cacheDirectory, 'packs', file.sha256, file.file)
  if ((await sha256(cached)) === file.sha256) return cached
  if (!file.url) {
    throw new ProfileError(
      `${file.file} has no public download. Put the file with SHA-256 ${file.sha256} in a folder and pass --files <folder>.` +
        (file.source ? ` It came from ${file.source}.` : ''),
    )
  }
  return download(file.url, file.sha256, cached, options.fetch, file.file)
}

/** The game folder's edits that select the profile's resource packs and shader pack. */
function selectionEdits(profile: ClientProfile): ClientEdit[] {
  return [
    {
      kind: 'options',
      path: 'options.txt',
      // The game writes it on the first start; until then, the rest comes from its defaults.
      create: true,
      values: { resourcePacks: resourcePacksValue(profile.enabledResourcePacks) },
    },
    {
      // Angelica writes it on the first start with shaders. Until then it reads its defaults, so it may be made here.
      kind: 'properties',
      path: 'config/shaders.properties',
      create: true,
      values: profile.shaderPack
        ? { enableShaders: 'true', shaderPack: profile.shaderPack }
        : { enableShaders: 'false' },
    },
  ]
}

async function editChanges(directory: string, edits: ClientEdit[]): Promise<Change[]> {
  const byPath = new Map<string, ClientEdit[]>()
  for (const edit of edits) byPath.set(edit.path, [...(byPath.get(edit.path) ?? []), edit])
  const changes: Change[] = []
  for (const [path, group] of byPath) {
    const file = join(directory, path)
    const creates = group.every((edit) => 'create' in edit && edit.create)
    if (!existsSync(file) && !creates)
      throw new ProfileError(
        `${path} is missing. Start the game once so it writes its settings, then run this again.`,
      )
    let text = existsSync(file) ? await readFile(file, 'utf8') : ''
    const changed: ClientEdit[] = []
    for (const edit of group) {
      const next = applyEdit(text, edit)
      if (next !== text) changed.push(edit)
      text = next
    }
    if (!changed.length) continue
    const after = text
    changes.push({
      path,
      description: changed.map(describeEdit).join('; '),
      apply: async () => {
        await mkdir(dirname(file), { recursive: true })
        await writeFile(file, after)
      },
    })
  }
  return changes
}

/**
 * Points Prism at a pinned JDK in `<cache>/jdks`, the one the servers run on, and downloads it when it is missing. On
 * Windows Prism gets `javaw`, which opens no console window beside the game.
 */
function javaChanges(jdk: Jdk, cacheDirectory: string): { changes: Change[]; edits: ClientEdit[] } {
  const home = jdkHome(cacheDirectory, jdk)
  if (!home)
    throw new ProfileError(
      `There is no pinned ${jdk} for ${process.platform}-${process.arch}, so the profile can't choose Prism's Java here.`,
    )
  const java = jdkToolPath(
    cacheDirectory,
    process.platform === 'win32' ? 'javaw' : 'java',
    jdk,
  ).replaceAll('\\', '/')
  const changes: Change[] = existsSync(java)
    ? []
    : [
        {
          path: relative(cacheDirectory, home).replaceAll('\\', '/'),
          description: `download the pinned ${jdk}`,
          apply: async () => void (await installJdk(cacheDirectory, jdk)),
        },
      ]
  return {
    changes,
    edits: [
      {
        kind: 'ini',
        path: 'instance.cfg',
        section: 'General',
        values: { OverrideJavaLocation: 'true', JavaPath: java },
      },
    ],
  }
}

/**
 * The JDK an instance runs on: the profile's, or by default the pinned Java 25 the servers run on, where this system
 * has a pin. Without one, Prism keeps its own choice.
 */
export function clientJdk(profile: ClientProfile, cacheDirectory: string): Jdk | false {
  if (profile.java !== undefined) return profile.java
  return jdkHome(cacheDirectory, 'java25') ? 'java25' : false
}

const packFolders = (profile: ClientProfile): [string, Pack[]][] => [
  ['mods', profile.mods],
  ['resourcepacks', profile.resourcePacks],
  ['shaderpacks', profile.shaderPacks],
]

/** Every difference between the target and the profile, without changing anything. Paths are from the game folder. */
export async function plan(
  target: Target,
  profile: ClientProfile,
  options: Options,
  cacheDirectory: string,
): Promise<Change[]> {
  const changes: Change[] = []
  for (const [folder, files] of packFolders(profile)) {
    for (const file of files) {
      const installed = join(target.game, folder, file.file)
      if ((await sha256(installed)) === file.sha256) continue
      changes.push({
        path: `${folder}/${file.file}`,
        description: existsSync(installed) ? 'replace a file whose hash differs' : 'add',
        apply: async () => {
          const source = await fetchFile(file, options, cacheDirectory)
          await mkdir(dirname(installed), { recursive: true })
          await copyFile(source, installed)
        },
      })
    }
  }
  // Other versions of an added mod are turned off, so only the profile's version loads.
  const mods = join(target.game, 'mods')
  const jars = existsSync(mods) ? await readdir(mods) : []
  for (const mod of profile.mods) {
    for (const file of jars.filter((name) => name !== mod.file && mod.replaces?.test(name))) {
      changes.push({
        path: `mods/${file}`,
        description: `disable, replaced by ${mod.file}`,
        apply: () => rename(join(mods, file), join(mods, `${file}.disabled`)),
      })
    }
  }
  for (const mod of profile.disabledMods) {
    const jar = join(mods, mod.file)
    if (!existsSync(jar)) continue
    changes.push({
      path: `mods/${mod.file}`,
      description: 'disable by renaming to .disabled',
      apply: () => rename(jar, `${jar}.disabled`),
    })
  }
  for (const file of profile.files) {
    const installed = join(target.game, file.path)
    if (existsSync(installed) && (await readFile(installed, 'utf8')) === file.content) continue
    changes.push({
      path: file.path,
      description: existsSync(installed) ? "replace with the profile's" : "add the profile's",
      apply: async () => {
        await mkdir(dirname(installed), { recursive: true })
        await writeFile(installed, file.content)
      },
    })
  }
  const listed = new Set(profile.resourcePacks.map((pack) => pack.file))
  for (const file of profile.enabledResourcePacks) {
    if (!listed.has(file))
      throw new ProfileError(`${profile.name} enables ${file}, which it doesn't list`)
  }
  if (profile.shaderPack && !profile.shaderPacks.some((pack) => pack.file === profile.shaderPack)) {
    throw new ProfileError(`${profile.name} loads ${profile.shaderPack}, which it doesn't list`)
  }
  changes.push(...(await editChanges(target.game, [...selectionEdits(profile), ...profile.edits])))
  if (target.instance) {
    const jdk = clientJdk(profile, cacheDirectory)
    const java = jdk ? javaChanges(jdk, cacheDirectory) : { changes: [], edits: [] }
    changes.push(...java.changes)
    const instanceChanges = await editChanges(target.instance, [
      ...profile.instanceEdits,
      ...java.edits,
    ])
    const prefix = relative(target.game, target.instance).replaceAll('\\', '/')
    changes.push(
      ...instanceChanges.map((change) => ({ ...change, path: `${prefix}/${change.path}` })),
    )
  }
  return changes
}

/** Fetches every file the changes need, so a pack with no download stops `apply` before it changes anything. */
export async function prefetch(
  profile: ClientProfile,
  options: Options,
  cacheDirectory: string,
  changes: Change[],
) {
  for (const [folder, files] of packFolders(profile)) {
    for (const file of files) {
      if (changes.some((change) => change.path === `${folder}/${file.file}`))
        await fetchFile(file, options, cacheDirectory)
    }
  }
}

/**
 * Applies every change, after copying each file it replaces into the game folder's `.profile-backups/<time>/`, in the
 * game folder's layout, so a file can be put back by copying it.
 */
export async function apply(target: Target, changes: Change[]) {
  if (!changes.length) return undefined
  const backup = join(
    target.game,
    '.profile-backups',
    new Date().toISOString().replace(/[:.]/g, '-'),
  )
  for (const change of changes) {
    const file = resolve(target.game, change.path)
    if (!existsSync(file)) continue
    const copy = join(backup, change.path.replaceAll('../', 'instance/'))
    await mkdir(dirname(copy), { recursive: true })
    await copyFile(file, copy)
  }
  for (const change of changes) await change.apply()
  return backup
}
