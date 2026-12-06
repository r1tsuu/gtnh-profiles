// The command line's commands and flags, shared by the parser and tab completion.

export const options = {
  profile: { type: 'string' },
  profiles: { type: 'string' },
  cache: { type: 'string' },
  port: { type: 'string' },
  world: { type: 'string' },
  memory: { type: 'string' },
  motd: { type: 'string' },
  offline: { type: 'boolean' },
  'no-generate': { type: 'boolean' },
  jars: { type: 'string' },
  files: { type: 'string' },
  prism: { type: 'string' },
  instances: { type: 'string' },
  server: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const

export type Flag = keyof typeof options

/** Each command's subcommands, and the flags each takes besides the global ones. */
export const commands: Record<string, Record<string, Flag[]>> = {
  list: {},
  server: {
    new: ['profile', 'port', 'world', 'memory', 'motd', 'offline', 'no-generate', 'jars'],
    start: ['memory'],
    check: ['profile', 'offline', 'jars'],
    apply: ['profile', 'offline', 'jars'],
  },
  client: {
    new: ['profile', 'files', 'instances'],
    check: ['profile', 'files', 'instances'],
    apply: ['profile', 'files', 'instances'],
    launch: ['prism', 'server', 'instances'],
  },
  completion: { powershell: [], zsh: [], bash: [] },
}

/** Flags every command takes. */
export const globalFlags: Flag[] = ['profiles', 'cache', 'help']

/** Whether a flag takes a value, as `--profile <name>`. */
export const takesValue = (flag: string) =>
  flag in options && options[flag as Flag].type === 'string'
