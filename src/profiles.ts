// Finds profiles by name: the built-in ones from `@gtnh-profiles/profiles` (this repository's `profiles/`), and the ones in a folder of the user's own, which
// holds `servers/*.ts` and `clients/*.ts` laid out the same way, each with the profile as its default export.
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { clients, servers } from '@gtnh-profiles/profiles'
import type { ClientProfile } from './client/edits.ts'
import { ProfileError } from './files.ts'
import type { Profile } from './server/edits.ts'

export const builtInServers: Profile[] = servers
export const builtInClients: ClientProfile[] = clients

export type Kind = 'servers' | 'clients'
type ProfileOf<K extends Kind> = K extends 'servers' ? Profile : ClientProfile

/** Whether a module's default export looks like a profile of the kind, and not a helper such as a HUD layout. */
function isProfile(kind: Kind, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const profile = value as Record<string, unknown>
  const common = typeof profile.name === 'string' && typeof profile.pack === 'object'
  return kind === 'servers'
    ? common && typeof profile.server === 'object'
    : common && Array.isArray(profile.resourcePacks)
}

/** The profiles in a user's folder, from `<folder>/servers` or `<folder>/clients`. */
export async function folderProfiles<K extends Kind>(folder: string, kind: K) {
  const directory = join(resolve(folder), kind)
  if (!existsSync(directory)) return []
  const found: ProfileOf<K>[] = []
  for (const file of (await readdir(directory))
    .filter((name) => /\.[cm]?[jt]s$/.test(name))
    .sort()) {
    const module = (await import(pathToFileURL(join(directory, file)).href)) as {
      default?: unknown
    }
    if (isProfile(kind, module.default)) found.push(module.default as ProfileOf<K>)
  }
  return found
}

/** Every profile of a kind: the built-in ones, then the folder's. A folder's profile may not reuse a built-in name. */
export async function allProfiles<K extends Kind>(kind: K, folder?: string) {
  const builtIn = (kind === 'servers' ? builtInServers : builtInClients) as ProfileOf<K>[]
  const own = folder ? await folderProfiles(folder, kind) : []
  const all = [...builtIn, ...own]
  const names = new Set<string>()
  for (const profile of all) {
    if (names.has(profile.name))
      throw new ProfileError(`Two ${kind.slice(0, -1)} profiles are named ${profile.name}`)
    names.add(profile.name)
  }
  return all
}

/** One profile by name. */
export async function findProfile<K extends Kind>(kind: K, name: string, folder?: string) {
  const all = await allProfiles(kind, folder)
  const profile = all.find((candidate) => candidate.name === name)
  if (!profile)
    throw new ProfileError(
      `No ${kind.slice(0, -1)} profile "${name}". Known: ${all.map((known) => known.name).join(', ')}`,
    )
  return profile
}
