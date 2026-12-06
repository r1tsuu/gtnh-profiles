import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gamesIn, instancesDirectory, launchCommand, prismDataDirectory, prismIn } from './prism.ts'

const instance = join(
  process.platform === 'win32' ? 'C:\\Users\\player\\Prism' : '/home/player/Prism',
  'instances',
  'gtnh',
)
const native = process.platform === 'win32' ? instance.replaceAll('\\', '/') : instance

test("the game running from an instance is found by its paths, and only that instance's", () => {
  const prism = `javaw.exe -Xms8192m -Djava.library.path=${native}/natives -cp x net.minecraft.launchwrapper.Launch`
  const other = `javaw.exe -Djava.library.path=${native}-test/natives -cp x net.minecraft.launchwrapper.Launch`
  const notJava = `explorer.exe ${native}`
  expect(gamesIn(instance, [prism, other, notJava])).toEqual([prism])
  expect(gamesIn(instance, [other])).toEqual([])
})

test("an open Prism is found, so apply doesn't edit instance.cfg under it", () => {
  expect(
    prismIn([`"C:\\Users\\player\\AppData\\Local\\Programs\\PrismLauncher\\prismlauncher.exe" `]),
  ).toBe(true)
  expect(prismIn(['/Applications/Prism Launcher.app/Contents/MacOS/prismlauncher'])).toBe(true)
  expect(
    prismIn([
      `javaw.exe -Djava.library.path=C:/Users/player/AppData/Roaming/PrismLauncher/instances/gtnh/natives`,
    ]),
  ).toBe(false)
})

test('launch asks Prism to start the instance by its folder name, joining a server when given', () => {
  expect(launchCommand('prismlauncher', instance, '127.0.0.1:25565')).toEqual([
    'prismlauncher',
    '--launch',
    'gtnh',
    '--server',
    '127.0.0.1:25565',
  ])
  expect(launchCommand('prismlauncher', instance)).toEqual(['prismlauncher', '--launch', 'gtnh'])
})

test("Prism's instances folder is InstanceDir in prismlauncher.cfg, relative to Prism's folder, else instances", async () => {
  const data = mkdtempSync(join(tmpdir(), 'gtnh-prism-'))
  expect(instancesDirectory(data)).toBe(join(data, 'instances'))
  await writeFile(join(data, 'prismlauncher.cfg'), '[General]\nInstanceDir=my instances\n')
  expect(instancesDirectory(data)).toBe(join(data, 'my instances'))
  const elsewhere = join(tmpdir(), 'elsewhere')
  await writeFile(join(data, 'prismlauncher.cfg'), `InstanceDir=${elsewhere}\nLanguage=en\n`)
  expect(instancesDirectory(data)).toBe(elsewhere)
})

test("Prism's folder is in the user's application data", () => {
  const roaming = join(tmpdir(), 'Roaming')
  const data = prismDataDirectory({ APPDATA: roaming, XDG_DATA_HOME: roaming })
  expect(data).toEndWith('PrismLauncher')
  if (process.platform !== 'darwin') expect(data).toBe(join(roaming, 'PrismLauncher'))
})
