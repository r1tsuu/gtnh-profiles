// Starts a player's Prism instance, and finds the game it runs.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'

/** Prism Launcher's own folder, holding `prismlauncher.cfg` and, by default, `instances`. */
export function prismDataDirectory(env: Record<string, string | undefined> = Bun.env) {
  if (process.platform === 'win32')
    return join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'PrismLauncher')
  if (process.platform === 'darwin')
    return join(homedir(), 'Library', 'Application Support', 'PrismLauncher')
  const native = join(env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'PrismLauncher')
  if (env.XDG_DATA_HOME || existsSync(native)) return native
  const flatpak = join(
    homedir(),
    '.var',
    'app',
    'org.prismlauncher.PrismLauncher',
    'data',
    'PrismLauncher',
  )
  return existsSync(flatpak) ? flatpak : native
}

/** The folder Prism keeps its instances in: `InstanceDir` in `prismlauncher.cfg`, relative to Prism's folder. */
export function instancesDirectory(data = prismDataDirectory()) {
  const config = join(data, 'prismlauncher.cfg')
  const text = existsSync(config) ? readFileSync(config, 'utf8') : ''
  const setting = /^InstanceDir=(.*)$/m.exec(text)?.[1]?.trim()
  return resolve(data, setting || 'instances')
}

/** Where Prism Launcher installs by default on this system, if it is there. */
export function defaultPrism(env: Record<string, string | undefined> = Bun.env) {
  const candidates =
    process.platform === 'win32'
      ? [
          join(
            env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'),
            'Programs',
            'PrismLauncher',
            'prismlauncher.exe',
          ),
          join(env.ProgramFiles ?? 'C:\Program Files', 'PrismLauncher', 'prismlauncher.exe'),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Prism Launcher.app/Contents/MacOS/prismlauncher']
        : ['/usr/bin/prismlauncher', '/usr/local/bin/prismlauncher']
  return candidates.find((candidate) => existsSync(candidate))
}

/** Prism's command line that starts the instance, joining `server` (`host:port`) when given. */
export function launchCommand(prism: string, instance: string, server?: string) {
  return [prism, '--launch', basename(resolve(instance)), ...(server ? ['--server', server] : [])]
}

const normalize = (path: string) => {
  const slashes = resolve(path).replaceAll('\\', '/').replace(/\/$/, '')
  return process.platform === 'win32' ? slashes.toLowerCase() : slashes
}

/**
 * The command lines among `commands` that are a Java game running from `folder`: Prism gives the game its instance's
 * natives and game folder as paths in the arguments. A path is matched whole, so `gtnh` doesn't match `gtnh-test`.
 */
export function gamesIn(folder: string, commands: string[]) {
  const wanted = normalize(folder)
  return commands.filter((command) => {
    const text =
      process.platform === 'win32' ? command.replaceAll('\\', '/').toLowerCase() : command
    if (!/java/i.test(text)) return false
    let at = text.indexOf(wanted)
    while (at >= 0) {
      const next = text[at + wanted.length]
      if (next === undefined || /[/"'\s;:]/.test(next)) return true
      at = text.indexOf(wanted, at + 1)
    }
    return false
  })
}

/**
 * Whether Prism Launcher runs among `commands`. Prism keeps each instance's `instance.cfg` in memory and writes it
 * back when it closes, which would undo an edit made while it is open.
 */
export const prismIn = (commands: string[]) =>
  commands.some((command) => /prismlauncher(\.exe)?["'\s]|prismlauncher(\.exe)?$/i.test(command))

/** Every running process's command line. */
export async function commandLines() {
  const command =
    process.platform === 'win32'
      ? [
          'powershell',
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }',
        ]
      : ['ps', '-axww', '-o', 'command=']
  const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'ignore' })
  const text = await new Response(child.stdout).text()
  await child.exited
  return text.split(/\r?\n/).filter(Boolean)
}

/** Whether a game runs from the folder, which a profile must not change under it. */
export async function gameRunning(folder: string) {
  return gamesIn(folder, await commandLines()).length > 0
}

/** Starts the instance through Prism, and waits up to `seconds` for its game to appear. */
export async function launch(prism: string, instance: string, server?: string, seconds = 90) {
  Bun.spawn(launchCommand(prism, instance, server), {
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
  }).unref()
  const until = Date.now() + seconds * 1000
  while (Date.now() < until) {
    if (await gameRunning(instance)) return true
    await Bun.sleep(2000)
  }
  return false
}
