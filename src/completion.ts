// Tab completion. The CLI works out the suggestions (`gtnhp complete`), and each shell gets a short script
// (`gtnhp completion <shell>`) that passes it the words typed so far. When the next argument is a path, it suggests
// nothing, and the shell's own path completion takes over. Servers in the servers folder complete by name.
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { prismDataDirectory, instancesDirectory } from './client/prism.ts'
import { defaultClientsDirectory, defaultServersDirectory } from './files.ts'
import { allProfiles } from './profiles.ts'
import { commands, type Flag, globalFlags, takesValue } from './options.ts'

/** Values worth suggesting for flags with a small set of usual values. */
const flagValues: Partial<Record<Flag, string[]>> = {
  memory: ['4G', '6G', '8G', '10G', '12G', '16G'],
  port: ['25565'],
}

/**
 * The suggestions for `current`, the word being typed, after `before`, the words typed before it (without the
 * program's name).
 */
export async function complete(
  before: string[],
  current: string,
  env: Record<string, string | undefined> = Bun.env,
): Promise<string[]> {
  const positionals: string[] = []
  const used = new Set<string>()
  let profiles = env.GTNH_PROFILES_DIR
  for (let index = 0; index < before.length; index++) {
    const word = before[index]!
    if (!word.startsWith('-')) {
      positionals.push(word)
      continue
    }
    const [flag, inline] = word.slice(2).split('=', 2)
    used.add(flag!)
    if (takesValue(flag!) && inline === undefined) {
      const value = before[++index]
      if (flag === 'profiles' && value) profiles = value
    } else if (flag === 'profiles' && inline) profiles = inline
  }
  const [group, mode] = positionals
  const matching = (items: string[]) => items.filter((item) => item.startsWith(current))

  // The value of the flag just before: `--profile <Tab>`.
  const previous = before.at(-1)
  const pending = previous?.startsWith('--') && !previous.includes('=') ? previous.slice(2) : ''
  if (pending && takesValue(pending) && !current.startsWith('--')) {
    if (pending === 'profile' && (group === 'server' || group === 'client')) {
      const kind = group === 'server' ? 'servers' : 'clients'
      const names = await allProfiles(kind, profiles).then(
        (found) => found.map((profile) => profile.name),
        () => [],
      )
      return matching(names)
    }
    return matching(flagValues[pending as Flag] ?? [])
  }

  if (current.startsWith('-')) {
    const flags = [...((group && mode && commands[group]?.[mode]) || []), ...globalFlags]
    return matching(flags.filter((flag) => !used.has(flag)).map((flag) => `--${flag}`))
  }
  if (positionals.length === 0) return matching(Object.keys(commands))
  if (positionals.length === 1 && group) return matching(Object.keys(commands[group] ?? {}))
  // Servers and instances by name, as the commands take them; any other folder is left to the shell.
  if (positionals.length === 2 && mode !== 'new' && !/[\\/]/.test(current)) {
    const folders =
      group === 'server'
        ? [defaultServersDirectory(env)]
        : group === 'client'
          ? [defaultClientsDirectory(env), instancesDirectory(prismDataDirectory(env))]
          : []
    const names = new Set<string>()
    for (const folder of folders.filter((candidate) => existsSync(candidate))) {
      for (const entry of await readdir(folder, { withFileTypes: true }))
        if ((entry.isDirectory() || entry.isSymbolicLink()) && !entry.name.startsWith('.'))
          names.add(entry.name)
    }
    return matching([...names].sort())
  }
  return []
}

const powershell = `# gtnh-profiles tab completion for PowerShell. Load it from $PROFILE with:
#   gtnhp completion powershell | Out-String | Invoke-Expression
Register-ArgumentCompleter -Native -CommandName gtnhp, gtnh-profiles -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  $before = @(
    $commandAst.CommandElements |
      Select-Object -Skip 1 |
      Where-Object { $_.Extent.EndOffset -lt $cursorPosition } |
      ForEach-Object {
        if ($_ -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $_.Value } else { $_.Extent.Text }
      }
  )
  # The word being typed goes first, behind a ':', since Windows PowerShell drops empty arguments.
  $items = @(& gtnhp complete ":$wordToComplete" @before 2>$null | Where-Object { $_ })
  # No output at all, not $null, hands the word to PowerShell's own path completion.
  if (-not $items.Count) { return }
  $items | ForEach-Object {
    $text = if ($_ -match '\s') { "'" + ($_ -replace "'", "''") + "'" } else { $_ }
    [System.Management.Automation.CompletionResult]::new($text, $_, 'ParameterValue', $_)
  }
}
`

const zsh = `# gtnh-profiles tab completion for zsh. Load it from ~/.zshrc, after compinit, with:
#   eval "$(gtnhp completion zsh)"
_gtnhp() {
  local -a items
  items=("\${(@f)$(gtnhp complete ":\${words[CURRENT]}" "\${(@)words[2,CURRENT-1]}" 2>/dev/null)}")
  items=(\${items:#})
  if (( \${#items} )); then
    compadd -- "\${items[@]}"
  else
    _files
  fi
}
compdef _gtnhp gtnhp gtnh-profiles
`

const bash = `# gtnh-profiles tab completion for bash. Load it from ~/.bashrc with:
#   eval "$(gtnhp completion bash)"
_gtnhp() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  local IFS=$'\\n'
  COMPREPLY=($(gtnhp complete ":$cur" "\${COMP_WORDS[@]:1:COMP_CWORD-1}" 2>/dev/null))
}
complete -o default -F _gtnhp gtnhp gtnh-profiles
`

export const shells = { powershell, zsh, bash } as const

/** The script that hooks a shell's tab completion up to `gtnhp complete`. */
export function completionScript(shell: string) {
  return shell in shells ? shells[shell as keyof typeof shells] : undefined
}

/**
 * `gtnhp complete :<current> <before...>`: prints one suggestion per line. The word being typed comes first, behind a
 * ':', so an empty one is still passed. Prints nothing on any error, so a broken profile never breaks the shell.
 */
export async function runComplete(args: string[]) {
  const [first, ...before] = args
  const current = first?.startsWith(':') ? first.slice(1) : (first ?? '')
  try {
    for (const item of await complete(before, current)) console.log(item)
  } catch {
    // Nothing to suggest.
  }
}
