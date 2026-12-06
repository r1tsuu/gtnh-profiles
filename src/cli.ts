#!/usr/bin/env bun
// gtnh-profiles: makes GTNH servers and keeps servers and Prism instances matching saved profiles.
import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  commandLines,
  defaultPrism,
  instancesDirectory,
  gameRunning,
  gamesIn,
  launch,
  launchCommand,
  prismIn,
} from './client/prism.ts'
import { newClient } from './client/install.ts'
import * as client from './client/profile.ts'
import { completionScript, runComplete, shells } from './completion.ts'
import {
  defaultCacheDirectory,
  defaultClientsDirectory,
  defaultServersDirectory,
  ProfileError,
} from './files.ts'
import { commands, options } from './options.ts'
import { allProfiles, findProfile } from './profiles.ts'
import { newServer, readState, startServer, writeState } from './server/install.ts'
import * as server from './server/profile.ts'

export const usage = `Usage: gtnh-profiles <command> [options]   (or: gtnhp <command> [options])

  list                           List the server and client profiles
  server new [name or folder]    Download the pack's server, apply a profile, generate the world. A name, or
                                 nothing (the profile's name), puts it in this repository's servers/ folder
      --profile <name>           The server profile (required)
      --port <port>              Game port (default 25565)
      --world <name>             World folder name (default World)
      --memory <size>            Java heap, such as 6G (default 6G)
      --motd <text>              Server list message
      --offline                  Offline mode, listening only on 127.0.0.1, for a local test server
      --no-generate              Don't generate the world now; the first start does
  server start <server>          Run the server in this terminal [--memory <size>]
  server check <server>          List how the server differs from its profile [--profile <name>]
  server apply <server>          Make the server match its profile [--profile <name>]
                                 <server> is a name in servers/ or a folder
  client new [name]              Download the pack's client into a new Prism instance with a profile applied, ready
                                 to start: kept in this repository's clients/ folder and linked into Prism's
      --profile <name>           The client profile (required)
      --instances <folder>       Prism's instances folder (default: from Prism's settings)
  client check <instance>        List how a Prism instance or game folder differs from a profile
  client apply <instance>        Make it match the profile
      --profile <name>           The client profile (required the first time; remembered after apply)
      --files <folder>           Mods and packs with no public download, or to use before downloading
  client launch <instance>       Start a Prism instance [--prism <path>] [--server <host:port>]
                                 <instance> is a name in clients/ or Prism's instances, or a folder
  completion <shell>             Print the tab completion script for powershell, zsh or bash

Options for every command:
  --profiles <folder>            Your own profiles, in <folder>/servers and <folder>/clients
                                 (default: $GTNH_PROFILES_DIR)
  --cache <folder>               Downloads and JDKs (default: $GTNH_PROFILES_CACHE, else .cache in this repository)
  --jars <folder>                Server mod jars to use before downloading
`

export type Flags = ReturnType<typeof parse>['values']

export function parse(argv: string[]) {
  return parseArgs({ args: argv, options, allowPositionals: true, strict: true })
}

/** A Java heap size such as `6G` or `8192M`. */
export function memorySize(value: string) {
  if (!/^\d+[MG]$/i.test(value))
    throw new ProfileError(`--memory must be like 6G or 8192M, not ${value}`)
  return value.toUpperCase()
}

export function port(value: string) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 65535)
    throw new ProfileError(`--port must be a port, not ${value}`)
  return number
}

/** Where a client folder remembers its profile: beside instance.cfg, or in a bare game folder. */
const clientStateFile = (target: client.Target) =>
  join(target.instance ?? target.game, 'gtnh-profile.json')

async function clientProfileName(target: client.Target, flag?: string) {
  if (flag) return flag
  const file = clientStateFile(target)
  if (existsSync(file)) {
    const state = JSON.parse(await readFile(file, 'utf8')) as { profile?: unknown }
    if (typeof state.profile === 'string') return state.profile
  }
  throw new ProfileError(`${target.label} has no remembered profile. Pass --profile <name>.`)
}

function report(changes: { path: string; description: string }[]) {
  for (const change of changes) console.log(`${change.path}: ${change.description}`)
}

async function list(flags: Flags) {
  for (const kind of ['servers', 'clients'] as const) {
    console.log(kind === 'servers' ? 'Server profiles:' : 'Client profiles:')
    for (const profile of await allProfiles(kind, flags.profiles))
      console.log(`  ${profile.name}  (GTNH ${profile.pack.value})`)
  }
  return 0
}

/** A bare name such as `survival`, rather than a path: a server in the servers folder. */
const isName = (argument: string) => /^[\w.-]+$/.test(argument) && !/^\.{1,2}$/.test(argument)

/**
 * A server's folder. `server new` puts a server given by name, or by nothing, in the servers folder, named after its
 * profile when nameless. Other commands take a path, or the name of a server in the servers folder.
 */
export function serverFolder(
  argument: string | undefined,
  mode: string,
  profile: string | undefined,
  servers = defaultServersDirectory(),
) {
  if (argument === undefined) {
    if (mode !== 'new' || !profile)
      throw new ProfileError(`server ${mode} needs a folder: gtnhp server ${mode} <folder>`)
    return join(servers, profile)
  }
  if (isName(argument) && (mode === 'new' || existsSync(join(servers, argument))))
    return join(servers, argument)
  return resolve(argument)
}

/** How to name a server on the command line: its name when it is in the servers folder, else its path. */
const serverArgument = (directory: string, servers = defaultServersDirectory()) =>
  resolve(dirname(directory)) === resolve(servers) ? basename(directory) : `"${directory}"`

async function serverCommand(
  mode: string,
  folder: string | undefined,
  flags: Flags,
  cache: string,
) {
  if (mode === 'new') {
    if (!flags.profile) throw new ProfileError('server new needs --profile <name>')
    const profile = await findProfile('servers', flags.profile, flags.profiles)
    const directory = serverFolder(folder, mode, profile.name)
    if (existsSync(directory) && (await readdir(directory)).length)
      throw new ProfileError(
        `${directory} already holds a server. Give the new one a name or folder: gtnhp server new <name> --profile ${profile.name}`,
      )
    await newServer({
      directory,
      profile,
      cacheDirectory: cache,
      port: port(flags.port ?? '25565'),
      world: flags.world ?? 'World',
      memory: memorySize(flags.memory ?? '6G'),
      offline: flags.offline,
      generate: !flags['no-generate'],
      jars: flags.jars && resolve(flags.jars),
      motd: flags.motd,
    })
    console.log(
      `Made ${directory} with ${profile.name}. Start it with: gtnhp server start ${serverArgument(directory)}`,
    )
    return 0
  }
  const directory = serverFolder(folder, mode, undefined)
  if (!existsSync(directory)) throw new ProfileError(`${folder} is not a folder`)
  const state = await readState(directory)
  if (mode === 'start') {
    const memory = memorySize(flags.memory ?? state?.memory ?? '6G')
    const port = await server.serverPort(directory)
    if (await server.listening(port))
      throw new ProfileError(`Something already listens on port ${port}. Is the server running?`)
    return startServer(directory, memory, cache)
  }
  const name = flags.profile ?? state?.profile
  if (!name) throw new ProfileError(`${folder} has no gtnh-profile.json. Pass --profile <name>.`)
  const profile = await findProfile('servers', name, flags.profiles)
  const offline = flags.offline ?? state?.offline
  const target: server.Target = { directory, label: directory, ...(offline ? { offline } : {}) }
  await server.requireInstallation(target, profile, mode !== 'check')
  const changes = await server.plan(
    target,
    { profile, jars: flags.jars && resolve(flags.jars) },
    cache,
  )
  report(changes)
  if (mode === 'check') {
    console.log(
      changes.length
        ? `${directory} differs from ${profile.name} in ${changes.length} places. Apply with: gtnhp server apply ${serverArgument(directory)}`
        : `${directory} matches ${profile.name}`,
    )
    return changes.length ? 1 : 0
  }
  const backup = await server.apply(target, changes)
  await writeState(directory, {
    profile: profile.name,
    memory: state?.memory ?? '6G',
    ...(offline ? { offline: true } : {}),
  })
  console.log(
    backup
      ? `Applied ${changes.length} changes to ${directory}. Backup: ${backup}`
      : `${directory} already matches ${profile.name}`,
  )
  return 0
}

/** An instance name rather than a path: no folder separators. Names may hold spaces, as Prism's do. */
const isInstanceName = (argument: string) =>
  !/[\\/]/.test(argument) && !/^\.{1,2}$/.test(argument) && !/^[A-Za-z]:/.test(argument)

/**
 * An instance's folder: a name in the clients folder, then in Prism's instances folder, else a path to an instance or
 * a bare game folder.
 */
export function clientFolder(
  argument: string,
  clients = defaultClientsDirectory(),
  instances = instancesDirectory(),
) {
  if (isInstanceName(argument)) {
    for (const folder of [clients, instances])
      if (existsSync(join(folder, argument))) return join(folder, argument)
  }
  return resolve(argument)
}

/**
 * The paths a running game may show for an instance: its folder, and the link to it in Prism's instances folder,
 * which is the path Prism starts it from.
 */
const instancePaths = (instance: string, instances = instancesDirectory()) => {
  const link = join(instances, basename(instance))
  return existsSync(link) && resolve(link) !== resolve(instance) ? [instance, link] : [instance]
}

async function anyGameRunning(paths: string[]) {
  const commands = await commandLines()
  return { commands, running: paths.some((path) => gamesIn(path, commands).length > 0) }
}

async function clientCommand(
  mode: string,
  argument: string | undefined,
  flags: Flags,
  cache: string,
) {
  const instances = resolve(flags.instances ?? instancesDirectory())
  if (mode === 'new') {
    if (!flags.profile) throw new ProfileError('client new needs --profile <name>')
    const profile = await findProfile('clients', flags.profile, flags.profiles)
    const name = argument ?? profile.name
    if (!isInstanceName(name))
      throw new ProfileError(
        `client new takes an instance name, not a path: it makes clients/<name> and links it into Prism`,
      )
    const made = await newClient({
      profile,
      clients: defaultClientsDirectory(),
      instances,
      name,
      cacheDirectory: cache,
      options: flags.files ? { files: resolve(flags.files) } : {},
    })
    await writeFile(
      join(made.directory, 'gtnh-profile.json'),
      `${JSON.stringify({ profile: profile.name }, null, 2)}\n`,
    )
    console.log(
      `Made ${made.directory} with ${profile.name} (${made.changes} changes), linked into Prism as ${made.link}.`,
    )
    console.log(
      `It shows in Prism as "${name}" (restart Prism if it is open). Start it with: gtnhp client launch "${name}"`,
    )
    return 0
  }
  const folder = clientFolder(argument!, defaultClientsDirectory(), instances)
  if (mode === 'launch') {
    const instance = folder
    if (!existsSync(join(instance, 'instance.cfg')))
      throw new ProfileError(`${argument} is not a Prism instance: it has no instance.cfg`)
    const prism = flags.prism ?? defaultPrism()
    if (!prism) throw new ProfileError('Prism Launcher was not found. Pass --prism <path>.')
    if ((await anyGameRunning(instancePaths(instance, instances))).running) {
      console.log(`${basename(instance)}'s game is already running`)
      return 0
    }
    console.log(`$ ${launchCommand(prism, instance, flags.server).join(' ')}`)
    if (await launch(prism, instance, flags.server)) {
      console.log(`The game is running${flags.server ? `, joining ${flags.server}` : ''}`)
      return 0
    }
    console.error("Prism didn't start the game within 90 seconds. Prism's window may say why.")
    return 1
  }
  const target = client.resolveTarget(folder)
  const profile = await findProfile(
    'clients',
    await clientProfileName(target, flags.profile),
    flags.profiles,
  )
  await client.requireInstallation(target, profile)
  const clientOptions = flags.files ? { files: resolve(flags.files) } : {}
  const changes = await client.plan(target, profile, clientOptions, cache)
  report(changes)
  if (mode === 'check') {
    console.log(
      changes.length
        ? `${target.label} differs from ${profile.name} in ${changes.length} places. Apply with: gtnhp client apply "${argument}"`
        : `${target.label} matches ${profile.name}`,
    )
    return changes.length ? 1 : 0
  }
  const { commands, running } = await anyGameRunning(
    instancePaths(target.instance ?? target.game, instances),
  )
  if (running) throw new ProfileError(`${target.label}'s game is running. Close it first.`)
  if (
    target.instance &&
    changes.some((change) => change.path.startsWith('../')) &&
    prismIn(commands)
  )
    throw new ProfileError(
      'Prism Launcher is open, and it writes instance.cfg back when it closes. Close Prism first.',
    )
  await client.prefetch(profile, clientOptions, cache, changes)
  const backup = await client.apply(target, changes)
  await writeFile(
    clientStateFile(target),
    `${JSON.stringify({ profile: profile.name }, null, 2)}\n`,
  )
  console.log(
    backup
      ? `Applied ${changes.length} changes to ${target.label}. Backup: ${backup}`
      : `${target.label} already matches ${profile.name}`,
  )
  return 0
}

/** Runs a command line, returning the exit code: 0 done or matching, 1 differs or failed to start, 2 refused. */
export async function run(argv: string[]): Promise<number> {
  // Before parsing, since a half-typed command line is not a valid one.
  if (argv[0] === 'complete') {
    await runComplete(argv.slice(1))
    return 0
  }
  if (argv[0] === 'completion') {
    const script = completionScript(argv[1] ?? '')
    if (!script || argv.length !== 2) {
      console.error(`Usage: gtnhp completion <${Object.keys(shells).join('|')}>`)
      return 2
    }
    process.stdout.write(script)
    return 0
  }
  let parsed: ReturnType<typeof parse>
  try {
    parsed = parse(argv)
  } catch (error) {
    console.error(`${(error as Error).message}\n\n${usage}`)
    return 2
  }
  const { values: flags, positionals } = parsed
  const [group, mode, folder] = positionals
  if (flags.help || !group) {
    console.log(usage)
    return flags.help ? 0 : 2
  }
  const resolved: Flags = { ...flags, profiles: flags.profiles ?? Bun.env.GTNH_PROFILES_DIR }
  const cache = resolve(flags.cache ?? defaultCacheDirectory())
  try {
    if (group === 'list' && positionals.length === 1) return await list(resolved)
    if ((group === 'server' || group === 'client') && mode && mode in commands[group]!) {
      const what = group === 'client' && mode === 'launch' ? 'instance' : 'folder'
      const a = what === 'instance' ? 'an' : 'a'
      if (!folder && mode !== 'new')
        throw new ProfileError(
          `${group} ${mode} needs ${a} ${what}: gtnhp ${group} ${mode} <${what}>${mode === 'new' ? ' --profile <name>' : ''}`,
        )
      if (positionals.length > 3)
        throw new ProfileError(
          `Unexpected ${positionals.slice(3).join(' ')}. Quote ${a} ${what} that has spaces in it.`,
        )
      return group === 'server'
        ? await serverCommand(mode, folder, resolved, cache)
        : await clientCommand(mode, folder, resolved, cache)
    }
    console.error(
      group in commands && group !== 'list' && group !== 'completion'
        ? `Unknown ${group} command ${mode ?? '(none)'}. Use one of: ${Object.keys(commands[group]!).join(', ')}`
        : usage,
    )
    return 2
  } catch (error) {
    if (!(error instanceof ProfileError)) throw error
    console.error(error.message)
    return 2
  }
}

if (import.meta.main) process.exitCode = await run(Bun.argv.slice(2))
