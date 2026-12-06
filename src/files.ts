// Hashing and hash-checked downloads into the cache, shared by server and client profiles.
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

/** A problem with a profile or the folder it is applied to, reported to the user without a stack trace. */
export class ProfileError extends Error {}

/** A download function. Tests replace it. */
export type Fetch = (url: string) => Promise<Response>

export const defaultFetch: Fetch = (url) =>
  fetch(url, { headers: { 'user-agent': 'gtnh-profiles' }, redirect: 'follow' })

/** A file's SHA-256, or undefined when it does not exist. Read as a stream, since server archives are large. */
export async function sha256(file: string) {
  if (!existsSync(file)) return undefined
  const hasher = new Bun.CryptoHasher('sha256')
  for await (const chunk of createReadStream(file)) hasher.update(chunk as Buffer)
  return hasher.digest('hex')
}

/** This repository's folder, wherever the CLI is run from. */
export const repository = fileURLToPath(new URL('../', import.meta.url))

/**
 * Where servers go when `server new` is given a name or nothing, in the repository's git-ignored `servers`.
 * `GTNH_PROFILES_SERVERS` moves it.
 */
export function defaultServersDirectory(env: Record<string, string | undefined> = Bun.env) {
  return env.GTNH_PROFILES_SERVERS || join(repository, 'servers')
}

/**
 * Where `client new` keeps Prism instances, in the repository's git-ignored `clients`, each linked into Prism's own
 * instances folder. `GTNH_PROFILES_CLIENTS` moves it.
 */
export function defaultClientsDirectory(env: Record<string, string | undefined> = Bun.env) {
  return env.GTNH_PROFILES_CLIENTS || join(repository, 'clients')
}

/**
 * The cache: downloads and JDKs, shared by every server and client, in the repository's git-ignored `.cache`.
 * `GTNH_PROFILES_CACHE` moves it.
 */
export function defaultCacheDirectory(env: Record<string, string | undefined> = Bun.env) {
  return env.GTNH_PROFILES_CACHE || join(repository, '.cache')
}

/**
 * The file at `cached` when its hash matches, else downloaded there from `url` through a `.partial` file. A download
 * whose hash differs is deleted and refused.
 */
export async function download(
  url: string,
  expected: string,
  cached: string,
  fetcher: Fetch = defaultFetch,
  name = url.split('/').at(-1)!,
) {
  if ((await sha256(cached)) === expected) return cached
  await mkdir(dirname(cached), { recursive: true })
  const response = await fetcher(url)
  if (!response.ok || !response.body)
    throw new ProfileError(`Downloading ${name} from ${url} failed with HTTP ${response.status}`)
  const partial = `${cached}.partial`
  await pipeline(
    Readable.from(response.body as unknown as AsyncIterable<Uint8Array>),
    createWriteStream(partial),
  )
  const actual = await sha256(partial)
  if (actual !== expected) {
    await rm(partial, { force: true })
    throw new ProfileError(
      `${name} from ${url} has SHA-256 ${actual}, but the profile expects ${expected}`,
    )
  }
  await rename(partial, cached)
  return cached
}
