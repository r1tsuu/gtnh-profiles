// Makes a new server from a pack's official download and a profile, and starts one on the pinned Java.
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { download, type Fetch } from '../files.ts'
import { installJdk, jdkToolPath } from '../jdks.ts'
import { unpack } from '../unpack.ts'
import type { Profile } from './edits.ts'
import { apply, plan, ProfileError, requireInstallation, type Target } from './profile.ts'

/** What `server new` records in the server's folder, so later commands need no flags. */
export interface ServerState {
  /** The server profile, by name. */
  profile: string
  /** The Java heap, such as `6G`, used for both `-Xms` and `-Xmx`. */
  memory: string
  offline?: boolean
}

export const stateFile = (directory: string) => join(directory, 'gtnh-profile.json')

export async function readState(directory: string): Promise<ServerState | undefined> {
  const file = stateFile(directory)
  if (!existsSync(file)) return undefined
  const state = JSON.parse(await readFile(file, 'utf8')) as Partial<ServerState>
  if (typeof state.profile !== 'string' || typeof state.memory !== 'string')
    throw new ProfileError(`${file} needs "profile" and "memory"`)
  return state as ServerState
}

export async function writeState(directory: string, state: ServerState) {
  await writeFile(stateFile(directory), `${JSON.stringify(state, null, 2)}\n`)
}

/** The pack's server archive, downloaded once into the cache and checked against the profile's hash. */
export function serverArchive(profile: Profile, cacheDirectory: string, fetcher?: Fetch) {
  const name = profile.server.url.split('/').at(-1)!
  console.log(`Fetching ${name}`)
  return download(
    profile.server.url,
    profile.server.sha256,
    join(cacheDirectory, 'servers', profile.server.sha256, name),
    fetcher,
  )
}

/** Sets keys in a server.properties text, adding missing ones. */
export function setServerProperties(text: string, values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}=[^\\r\\n]*`, 'm')
    text = line.test(text)
      ? text.replace(line, `${key}=${value}`)
      : `${text.trimEnd()}\n${key}=${value}\n`
  }
  return text
}

/** Writes `eula=true`, which a Minecraft server needs before it starts. */
export async function acceptEula(directory: string) {
  const file = join(directory, 'eula.txt')
  const text = existsSync(file) ? await readFile(file, 'utf8') : ''
  await writeFile(
    file,
    /^eula=/m.test(text)
      ? text.replace(/^eula=[^\r\n]*/m, 'eula=true')
      : `${text.trimEnd()}\neula=true\n`,
  )
}

/**
 * Unpacks the server archive into `destination`, which must be missing or empty, through a staging folder beside it,
 * sets the given server.properties keys and accepts the EULA.
 */
export async function unpackServer(
  archive: string,
  destination: string,
  properties: Record<string, string>,
) {
  if (existsSync(destination)) {
    if ((await readdir(destination)).length)
      throw new ProfileError(
        `${destination} is not empty. Make a new server in a new folder, or use server apply on an existing one.`,
      )
    await rm(destination, { recursive: true })
  }
  await mkdir(dirname(destination), { recursive: true })
  const staging = `${destination}.installing`
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging)
  try {
    await unpack(archive, staging).catch((error: Error) => {
      throw new ProfileError(error.message)
    })
    const file = join(staging, 'server.properties')
    await writeFile(
      file,
      setServerProperties(existsSync(file) ? await readFile(file, 'utf8') : '', properties),
    )
    await acceptEula(staging)
    await rename(staging, destination)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

/** The command line that runs the server, as the pack's own start script does, on the pinned Java 25. */
export function serverCommand(cacheDirectory: string, memory: string, extra: string[] = []) {
  return [
    jdkToolPath(cacheDirectory, 'java', 'java25'),
    `-Xms${memory}`,
    `-Xmx${memory}`,
    '-Dfml.readTimeout=180',
    '-Duser.language=en',
    '@java9args.txt',
    '-jar',
    'lwjgl3ify-forgePatches.jar',
    'nogui',
    ...extra,
  ]
}

/** Starts the server on a world until it is ready, then stops it. A world that does not exist yet is generated. */
async function startOnce(directory: string, world: string, memory: string, cacheDirectory: string) {
  const log = join(directory, 'logs', `profile-${world}.log`)
  await mkdir(dirname(log), { recursive: true })
  const output = createWriteStream(log)
  await installJdk(cacheDirectory, 'java25')
  const [java, ...args] = serverCommand(cacheDirectory, memory, ['--world', world])
  const child = spawn(java!, args, {
    cwd: directory,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stdout.pipe(output)
  child.stderr.pipe(output)
  const exited = new Promise<null | number>((done) => {
    child.on('exit', done)
    child.on('error', () => done(null))
  })
  let ready = false
  child.stdout.on('data', (chunk: Buffer) => {
    if (!ready && /\]: Done \(/.test(chunk.toString())) {
      ready = true
      child.stdin.write('stop\n')
    }
  })
  const timer = setTimeout(() => child.kill(), 20 * 60_000)
  const code = await exited
  clearTimeout(timer)
  output.end()
  if (!ready) throw new ProfileError(`The server did not start (exit ${code}). See ${log}`)
}

export interface NewServer {
  directory: string
  profile: Profile
  cacheDirectory: string
  port: number
  world: string
  memory: string
  offline?: boolean
  /** Leave the world to the first real start, instead of generating it now. */
  generate?: boolean
  jars?: string
  motd?: string
}

/** Installs a server from the pack's download, applies the profile to it, and generates its world. */
export async function newServer(server: NewServer) {
  const { directory, profile, cacheDirectory, memory } = server
  const archive = await serverArchive(profile, cacheDirectory)
  console.log(`Unpacking into ${directory}`)
  await unpackServer(archive, directory, {
    'server-port': String(server.port),
    'level-name': server.world,
    ...(server.motd ? { motd: server.motd } : {}),
  })
  await writeState(directory, {
    profile: profile.name,
    memory,
    ...(server.offline ? { offline: true } : {}),
  })
  // A throwaway world lets every mod write its configuration without generating the real world before the profile's
  // world generation is in place.
  const throwaway = 'profile-first-start'
  console.log('Starting the server once so its mods write their configuration')
  try {
    await startOnce(directory, throwaway, memory, cacheDirectory)
  } finally {
    await rm(join(directory, throwaway), { recursive: true, force: true })
    await rm(join(directory, 'config', 'JourneyMapServer', `${throwaway}.cfg`), { force: true })
  }
  const target: Target = { directory, label: directory, offline: server.offline }
  await requireInstallation(target, profile)
  const changes = await plan(target, { profile, jars: server.jars }, cacheDirectory)
  await apply(target, changes)
  console.log(`Applied ${changes.length} changes from ${profile.name}`)
  if (server.generate !== false) {
    console.log(`Generating ${server.world} with the profile's world generation`)
    await startOnce(directory, server.world, memory, cacheDirectory)
  }
}

/** Runs the server in the foreground, with its console on this terminal, until it stops. */
export async function startServer(directory: string, memory: string, cacheDirectory: string) {
  if (!existsSync(join(directory, 'lwjgl3ify-forgePatches.jar')))
    throw new ProfileError(
      `${directory} is not a GTNH server: it has no lwjgl3ify-forgePatches.jar`,
    )
  await installJdk(cacheDirectory, 'java25')
  const [java, ...args] = serverCommand(cacheDirectory, memory)
  console.log(`$ ${[java, ...args].join(' ')}`)
  const child = spawn(java!, args, { cwd: directory, stdio: 'inherit' })
  return new Promise<number>((done) => {
    child.on('exit', (code) => done(code ?? 1))
    child.on('error', (error) => {
      console.error(error.message)
      done(1)
    })
  })
}
