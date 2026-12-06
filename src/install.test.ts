import { expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { repository } from './files.ts'

const read = (file: string) => readFile(join(repository, file), 'utf8')
const raw = 'https://raw.githubusercontent.com/r1tsuu/gtnh-profiles/main'

test("the README's install commands fetch the installers from this repository's main branch", async () => {
  const readme = await read('README.md')
  expect(readme).toContain(`curl -fsSL ${raw}/install.sh | bash`)
  expect(readme).toContain(`irm ${raw}/install.ps1 | iex`)
  for (const installer of ['install.sh', 'install.ps1']) {
    const text = await read(installer)
    expect(text).toContain(`${raw}/${installer}`)
    expect(text).toContain('https://github.com/r1tsuu/gtnh-profiles.git')
  }
})

test('the installers check the Bun version that package.json pins', async () => {
  const { packageManager } = JSON.parse(await read('package.json')) as { packageManager: string }
  const [major, minor] = packageManager.replace('bun@', '').split('.')
  expect(await read('install.sh')).toContain(`major == ${major} && minor < ${minor}`)
  expect(await read('install.ps1')).toContain(`-lt [version] '${major}.${minor}.0'`)
})

test('the installers mark what they add to startup files, so a second run adds nothing', async () => {
  expect(await read('install.sh')).toContain(`grep -q '^# gtnh-profiles$'`)
  expect(await read('install.ps1')).toContain(`'^# gtnh-profiles tab completion$'`)
})

test('the PowerShell installer is plain ASCII and parses, so Windows PowerShell 5.1 reads it as written', async () => {
  const text = await read('install.ps1')
  expect(/^[\x00-\x7f]*$/.test(text)).toBe(true)
  if (process.platform !== 'win32') return
  const parse = Bun.spawnSync([
    'powershell',
    '-NoProfile',
    '-Command',
    `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${join(repository, 'install.ps1')}', [ref]$null, [ref]$e); $e.Count`,
  ])
  expect(parse.stdout.toString().trim()).toBe('0')
})

test('the shell installer parses', () => {
  // Windows' own bash.exe, in System32, is WSL's, which may not be installed. Git's or MSYS2's bash will do.
  const bash = Bun.which('bash')
  if (!bash || /system32/i.test(bash)) return
  const parse = Bun.spawnSync([bash, '-n', join(repository, 'install.sh')])
  expect(parse.exitCode).toBe(0)
})
