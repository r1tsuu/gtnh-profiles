// Pinned JDKs, by URL and SHA-256 for each system, downloaded into `<cache>/jdks` on first use, so nothing relies on a
// Java the user installed. Java 25 runs the servers and, when a client profile asks for it, Prism's game. A system
// without a pin, such as Linux, falls back to the `java` on PATH.
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { unpack } from './unpack.ts'

export type Jdk = 'java8' | 'java17' | 'java21' | 'java25'

export interface Pin {
  url: string
  sha256: string
  /**
   * The folder the archive unpacks to, and the JDK's folder in `cacheDirectory/jdks`. macOS archives keep the JDK in a
   * bundle's `Contents/Home`, beside the bundle's own files, and the install moves it up, so `bin/java` sits in the same
   * place on every system.
   */
  folder: string
}

/** Pins by JDK and by `${process.platform}-${process.arch}`, with the SHA-256 each vendor publishes through foojay. */
export const pinnedJdks: Record<Jdk, Record<string, Pin>> = {
  java25: {
    'win32-x64': {
      url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jdk_x64_windows_hotspot_25.0.5_8.zip',
      sha256: '636bdc13dc649ddc7d5921c5c7d23cca6e44fd19d662b45cc9c02135a6c96c42',
      folder: 'jdk-25.0.5+8',
    },
    'darwin-arm64': {
      url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jdk_aarch64_mac_hotspot_25.0.5_8.tar.gz',
      sha256: '36dc14d797aaff6d89aab302cd053fdba6207dfdcf772052fa7b023a94b0e857',
      folder: 'jdk-25.0.5+8',
    },
  },
  java17: {
    'win32-x64': {
      url: 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21%2B9/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21_9.zip',
      sha256: '98518ecf554465057ee5509462631deeee374bc368c12a411d225cd29381f84b',
      folder: 'jdk-17.0.21+9',
    },
    'darwin-arm64': {
      url: 'https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21%2B9/OpenJDK17U-jdk_aarch64_mac_hotspot_17.0.21_9.tar.gz',
      sha256: '78b08c7f5a0598242d5719c022e19479cb4a3aa45c37c19726a757a469ed1c15',
      folder: 'jdk-17.0.21+9',
    },
  },
  java21: {
    'win32-x64': {
      url: 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B9/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13_9.zip',
      sha256: 'a4dbaa05fca4bd89d84584e58c459bd732efebb1722af80ab13c6516832004f9',
      folder: 'jdk-21.0.13+9',
    },
    'darwin-arm64': {
      url: 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B9/OpenJDK21U-jdk_aarch64_mac_hotspot_21.0.13_9.tar.gz',
      sha256: 'bf036b35b071bfb2f54f2c0af8ee8d88afa95ee6eb3dce02c0f94cfc2524d04a',
      folder: 'jdk-21.0.13+9',
    },
  },
  // Azul Zulu, since Adoptium has no Temurin 8 for Apple Silicon.
  java8: {
    'win32-x64': {
      url: 'https://cdn.azul.com/zulu/bin/zulu8.98.0.201-ca-jdk8.0.514-win_x64.zip',
      sha256: 'ab833a2af66a80e003dacc97c598eaa8fa1a54c2be441e661ef80214eba99a97',
      folder: 'zulu8.98.0.201-ca-jdk8.0.514-win_x64',
    },
    'darwin-arm64': {
      url: 'https://cdn.azul.com/zulu/bin/zulu8.98.0.201-ca-jdk8.0.514-macosx_aarch64.tar.gz',
      sha256: '792935f732653f5c4fd4cdc68e3ade65cb1fa1fda6b6769fc5dd8098b330b298',
      folder: 'zulu8.98.0.201-ca-jdk8.0.514-macosx_aarch64',
    },
  },
}

/** Pins for some JDKs, as tests give them. */
export type Pins = Partial<Record<Jdk, Record<string, Pin>>>

export const jdks = Object.keys(pinnedJdks) as Jdk[]
const thisPlatform = `${process.platform}-${process.arch}`

/** A pinned JDK's home in `cacheDirectory/jdks`, downloaded or not, or undefined when this system has no pin for it. */
export function jdkHome(
  cacheDirectory: string,
  jdk: Jdk,
  pins: Pins = pinnedJdks,
  platform = thisPlatform,
) {
  const pin = pins[jdk]?.[platform]
  return pin && join(cacheDirectory, 'jdks', pin.folder)
}

/**
 * The path of a tool in a pinned JDK's `bin`, such as `java` or `jcmd`, downloaded or not. On a system without a pin,
 * the bare name, which PATH resolves.
 */
export function jdkToolPath(cacheDirectory: string, tool = 'java', jdk: Jdk = 'java25') {
  const home = jdkHome(cacheDirectory, jdk)
  return home ? join(home, 'bin', process.platform === 'win32' ? `${tool}.exe` : tool) : tool
}

/** The path of a tool in a pinned JDK, downloading the JDK first when it is missing. */
export async function jdkTool(cacheDirectory: string, tool = 'java', jdk: Jdk = 'java25') {
  await installJdk(cacheDirectory, jdk)
  return jdkToolPath(cacheDirectory, tool, jdk)
}

async function sha256(file: string) {
  const hasher = new Bun.CryptoHasher('sha256')
  for await (const chunk of createReadStream(file)) hasher.update(chunk as Buffer)
  return hasher.digest('hex')
}

/**
 * A pinned JDK's home, downloaded, checked and unpacked on first use, or undefined when this system has no pin for it.
 * A `.sha256` file beside its folder records that its archive matched the pin. Each install downloads and unpacks
 * into names of its own and moves the result into place, so two that run at once, in one process or two, don't break each other's.
 */
export async function installJdk(
  cacheDirectory: string,
  jdk: Jdk,
  pins: Pins = pinnedJdks,
  platform = thisPlatform,
) {
  const pin = pins[jdk]?.[platform]
  if (!pin) return undefined
  const root = join(cacheDirectory, 'jdks')
  const home = join(root, pin.folder)
  const marker = `${home}.sha256`
  const installed = async () =>
    existsSync(home) && existsSync(marker) && (await readFile(marker, 'utf8')).trim() === pin.sha256
  if (await installed()) return home
  await mkdir(root, { recursive: true })
  console.error(`Downloading ${pin.url}`)
  const response = await fetch(pin.url, { headers: { 'user-agent': 'gtnh-profiles' } })
  if (!response.ok || !response.body)
    throw new Error(`Downloading ${pin.url} failed with HTTP ${response.status}`)
  const own = `${pin.folder}.${process.pid}-${crypto.randomUUID().slice(0, 8)}`
  const archive = join(root, `${own}.partial${pin.url.endsWith('.zip') ? '.zip' : '.tar.gz'}`)
  const staging = join(root, `${own}.unpacking`)
  try {
    await pipeline(
      Readable.from(response.body as unknown as AsyncIterable<Uint8Array>),
      createWriteStream(archive),
    )
    const actual = await sha256(archive)
    if (actual !== pin.sha256)
      throw new Error(`${pin.url} has SHA-256 ${actual}, but ${pin.sha256} is pinned`)
    await unpack(archive, staging)
    const bundle = join(staging, pin.folder, 'Contents', 'Home')
    const unpacked = existsSync(join(bundle, 'bin')) ? bundle : join(staging, pin.folder)
    if (!existsSync(join(unpacked, 'bin')))
      throw new Error(`${pin.url} did not unpack to ${pin.folder} with a bin folder`)
    if (await installed()) return home
    // A folder without a matching marker is a broken earlier install, unless another install moves its copy in now.
    const recorded = existsSync(marker) ? (await readFile(marker, 'utf8')).trim() : undefined
    if (recorded !== pin.sha256) await rm(home, { recursive: true, force: true })
    try {
      await rename(unpacked, home)
    } catch (error) {
      // Another install moved its copy of the same checked archive into place first.
      if (!existsSync(home)) throw error
    }
    await writeFile(marker, pin.sha256)
    return home
  } finally {
    await rm(archive, { force: true })
    await rm(staging, { recursive: true, force: true })
  }
}

/** Every pinned JDK this system has, downloaded when missing. */
export async function installJdks(cacheDirectory: string) {
  for (const jdk of jdks) await installJdk(cacheDirectory, jdk)
}
