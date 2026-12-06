// Makes a new Prism instance from the pack's official client download and a client profile, ready to start: the
// profile makes the settings files the game would otherwise write on its first start. The instance lives in this
// repository's clients folder, and Prism finds it through a link in its own instances folder.
import { existsSync, lstatSync } from 'node:fs'
import { cp, mkdir, readdir, rename, rm, symlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { download, type Fetch, ProfileError } from '../files.ts'
import { unpack } from '../unpack.ts'
import type { ClientProfile } from './edits.ts'
import { type Options, plan, prefetch, requireInstallation, type Target } from './profile.ts'

export interface NewClient {
  profile: ClientProfile
  /** Where the instance itself goes: this repository's clients folder. */
  clients: string
  /** Prism's instances folder, which gets a link to the instance. */
  instances: string
  /** The instance's folder name, which is also its name in Prism. */
  name: string
  cacheDirectory: string
  options?: Options
  fetch?: Fetch
}

/** The pack's client archive, downloaded once into the cache and checked against the profile's hash. */
export function clientArchive(profile: ClientProfile, cacheDirectory: string, fetcher?: Fetch) {
  if (!profile.client)
    throw new ProfileError(
      `${profile.name} names no client download, so it can't make a new instance`,
    )
  const file = profile.client.url.split('/').at(-1)!
  console.log(`Fetching ${file}`)
  return download(
    profile.client.url,
    profile.client.sha256,
    join(cacheDirectory, 'clients', profile.client.sha256, file),
    fetcher,
  )
}

/** The instance inside an unpacked archive: the folder holding `instance.cfg`, at the top or one folder down. */
async function unpackedInstance(folder: string) {
  if (existsSync(join(folder, 'instance.cfg'))) return folder
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(folder, entry.name, 'instance.cfg')))
      return join(folder, entry.name)
  }
  throw new ProfileError('The client download holds no Prism instance (no instance.cfg)')
}

/** Moves a folder, copying when it crosses drives. */
async function move(from: string, to: string) {
  try {
    await rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await cp(from, to, { recursive: true })
    await rm(from, { recursive: true, force: true })
  }
}

/** Whether anything, a link included, is at the path. */
const taken = (path: string) => {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

/**
 * Links a folder into another place: a directory junction on Windows, which needs no administrator rights, else a
 * symbolic link. Prism lists and launches it like any instance folder.
 */
export async function linkFolder(target: string, link: string) {
  await mkdir(dirname(link), { recursive: true })
  await symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir')
}

/**
 * Unpacks the pack's client into a staging folder, applies the profile there, and only then moves it into the clients
 * folder and links it into Prism's, so Prism never sees a half-made instance. Returns the instance's folder.
 */
export async function newClient(client: NewClient) {
  const { profile, clients, instances, name, cacheDirectory } = client
  if (!/^[^<>:"/\\|?*]+$/.test(name) || name.trim() !== name || name.startsWith('.'))
    throw new ProfileError(`"${name}" can't be an instance name`)
  const destination = join(clients, name)
  const link = join(instances, name)
  for (const path of [destination, link]) {
    if (taken(path))
      throw new ProfileError(
        `${path} already exists. Pick another name, or use client apply on that instance.`,
      )
  }
  const archive = await clientArchive(profile, cacheDirectory, client.fetch)
  const staging = join(clients, `.${name}.installing`)
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  try {
    console.log(`Unpacking ${profile.name}'s client`)
    await unpack(archive, staging).catch((error: Error) => {
      throw new ProfileError(error.message)
    })
    const instance = await unpackedInstance(staging)
    const target: Target = { label: name, instance, game: join(instance, '.minecraft') }
    await requireInstallation(target, profile)
    const options = client.options ?? {}
    const changes = await plan(
      target,
      {
        ...profile,
        // Prism shows the instance by this name.
        instanceEdits: [
          ...profile.instanceEdits,
          { kind: 'ini', path: 'instance.cfg', section: 'General', values: { name } },
        ],
      },
      options,
      cacheDirectory,
    )
    await prefetch(profile, options, cacheDirectory, changes)
    // A new instance has nothing to back up.
    for (const change of changes) await change.apply()
    await mkdir(dirname(destination), { recursive: true })
    await move(instance, destination)
    await linkFolder(destination, link)
    return { directory: destination, link, changes: changes.length }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
