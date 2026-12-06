// Checks a GTNH server installation against a server profile, and applies the profile to it.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { download, type Fetch, sha256 } from '../files.ts'
import { applyEdit, describeEdit, type Edit, type Profile, ProfileError } from './edits.ts'

export { ProfileError }

export interface Target {
  directory: string
  label: string
  /**
   * An offline-mode server: no client needs a Microsoft account to join it, so it listens only on `127.0.0.1`, and
   * its listed players get their offline-mode UUIDs.
   */
  offline?: boolean
}

export interface Options {
  profile: Profile
  /** A folder with mod jars to use before the cache and the download. */
  jars?: string
  /** Fetches a download. Tests replace it. */
  fetch?: Fetch
}

/** One difference between an installation and the profile, with what applying it would do. */
export interface Change {
  path: string
  description: string
  apply: () => Promise<void>
}

/** What only an offline-mode server changes. */
const offlineEdits: Edit[] = [
  {
    kind: 'properties',
    path: 'server.properties',
    values: { 'online-mode': 'false', 'server-ip': '127.0.0.1' },
  },
]

/** The offline-mode UUID the server gives a player name: a name-based UUID of `OfflinePlayer:<name>`. */
export function offlineId(name: string) {
  const hash = createHash('md5').update(`OfflinePlayer:${name}`).digest()
  hash[6] = (hash[6]! & 0x0f) | 0x30
  hash[8] = (hash[8]! & 0x3f) | 0x80
  const hex = hash.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The entries of a whitelist or operator list without an offline-mode twin, with that twin added after each. In
 * offline mode a player joins with the UUID of their name, so a list keyed by online UUIDs would turn them away.
 */
export function withOfflineIds(entries: { uuid: string; name: string }[]) {
  const known = new Set(entries.map((entry) => entry.uuid))
  const added = entries
    .filter((entry) => !known.has(offlineId(entry.name)))
    .map((entry) => ({ ...entry, uuid: offlineId(entry.name) }))
  return { entries: [...entries, ...added], added: added.length }
}

async function readText(directory: string, path: string) {
  const file = join(directory, path)
  if (!existsSync(file)) {
    throw new ProfileError(
      `${path} is missing. Start the server once so its mods write their configuration, then run this again.`,
    )
  }
  return readFile(file, 'utf8')
}

/** The game port in an installation's `server.properties`. */
export async function serverPort(directory: string) {
  const file = join(directory, 'server.properties')
  const properties = existsSync(file) ? await readFile(file, 'utf8') : ''
  return Number(/^server-port=(\d+)/m.exec(properties)?.[1] ?? 25565)
}

/** Whether something listens on the port on this machine. */
export function listening(port: number) {
  return new Promise<boolean>((done) => {
    const socket = connect({ host: '127.0.0.1', port }, () => {
      socket.destroy()
      done(true)
    })
    socket.on('error', () => done(false))
    socket.setTimeout(1000, () => {
      socket.destroy()
      done(false)
    })
  })
}

/** Refuses an installation of another pack version, and, when it is about to be changed, one whose server is running. */
export async function requireInstallation(target: Target, profile: Profile, stopped = true) {
  const { path, key, value } = profile.pack
  const text = await readText(target.directory, path)
  const found = new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1]?.trim()
  if (found !== value)
    throw new ProfileError(
      `${target.label} is not GTNH ${value}: ${path} has ${key}=${found ?? 'nothing'}`,
    )
  const port = await serverPort(target.directory)
  if (stopped && (await listening(port)))
    throw new ProfileError(
      `A server is listening on ${target.label}'s port ${port}. Stop it first.`,
    )
}

/** Every difference between the installation and the profile, without changing anything. */
export async function plan(
  target: Target,
  options: Options,
  cacheDirectory: string,
): Promise<Change[]> {
  const { profile } = options
  const changes: Change[] = []
  const { directory } = target
  const mods = join(directory, 'mods')

  for (const mod of profile.mods) {
    const installed = join(mods, mod.file)
    if ((await sha256(installed)) === mod.sha256) continue
    changes.push({
      path: `mods/${mod.file}`,
      description: existsSync(installed) ? 'replace a jar whose hash differs' : 'add',
      apply: async () => {
        const local = options.jars && join(options.jars, mod.file)
        const source =
          local && (await sha256(local)) === mod.sha256
            ? local
            : await download(
                mod.url,
                mod.sha256,
                join(cacheDirectory, 'mods', mod.sha256, mod.file),
                options.fetch,
                mod.file,
              )
        await mkdir(mods, { recursive: true })
        await copyFile(source, installed)
      },
    })
  }

  // Other versions of an added mod are turned off, so only the profile's version loads.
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

  // Edits to one file are applied in order, so each is reported only when it changes something.
  const byPath = new Map<string, Edit[]>()
  for (const edit of [...profile.edits, ...(target.offline ? offlineEdits : [])]) {
    byPath.set(edit.path, [...(byPath.get(edit.path) ?? []), edit])
  }
  for (const [path, edits] of byPath) {
    let text = await readText(directory, path)
    const changed: Edit[] = []
    for (const edit of edits) {
      const next = applyEdit(text, edit)
      if (next !== text) changed.push(edit)
      text = next
    }
    if (!changed.length) continue
    const after = text
    changes.push({
      path,
      description: changed.map(describeEdit).join('; '),
      apply: () => writeFile(join(directory, path), after),
    })
  }

  if (target.offline) {
    for (const path of ['whitelist.json', 'ops.json']) {
      const file = join(directory, path)
      if (!existsSync(file)) continue
      const { entries, added } = withOfflineIds(JSON.parse(await readFile(file, 'utf8')))
      if (!added) continue
      changes.push({
        path,
        description: `add the offline-mode UUIDs of ${added} ${added === 1 ? 'player' : 'players'}`,
        apply: () => writeFile(file, JSON.stringify(entries, null, 2)),
      })
    }
  }
  return changes
}

/**
 * Applies every change, after copying each file it replaces into `.profile-backups/<time>/`, the installation's
 * folder layout, so a file can be put back by copying it. Returns the backup folder, or undefined when nothing changed.
 */
export async function apply(target: Target, changes: Change[]) {
  if (!changes.length) return undefined
  const backup = join(
    target.directory,
    '.profile-backups',
    new Date().toISOString().replace(/[:.]/g, '-'),
  )
  for (const change of changes) {
    const file = join(target.directory, change.path)
    if (!existsSync(file)) continue
    await mkdir(dirname(join(backup, change.path)), { recursive: true })
    await copyFile(file, join(backup, change.path))
  }
  for (const change of changes) await change.apply()
  return backup
}
