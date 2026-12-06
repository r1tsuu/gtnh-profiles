// Unpacks a zip or tar archive with the system's own tools, through Bun Shell. Windows uses its own tar, which reads zip
// archives and drive-letter paths: Git's GNU tar can come first on PATH, and reads `C:` as a host. Elsewhere zip
// archives, jars included, go to unzip and the rest to tar.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const isZip = (archive: string) => /\.(zip|jar)$/i.test(archive)

/** Unpacks `archive` into the folder `into`, which is created if missing, leaving out entries under `exclude`'s folders. */
export async function unpack(archive: string, into: string, options: { exclude?: string[] } = {}) {
  const { $ } = await import('bun')
  await mkdir(into, { recursive: true })
  const exclude = options.exclude ?? []
  const result =
    process.platform === 'win32'
      ? await $`${join(Bun.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')} -xf ${archive} -C ${into} ${exclude.flatMap((folder) => ['--exclude', folder])}`
          .quiet()
          .nothrow()
      : isZip(archive)
        ? await $`unzip -q -o ${archive} -d ${into} ${exclude.length ? ['-x', ...exclude.map((folder) => `${folder}/*`)] : []}`
            .quiet()
            .nothrow()
        : await $`tar -xf ${archive} -C ${into} ${exclude.flatMap((folder) => ['--exclude', folder])}`
            .quiet()
            .nothrow()
  // unzip exits 11 when an exclusion matches nothing, which leaves the archive unpacked in full.
  const excludedNothing =
    result.exitCode === 11 && exclude.length > 0 && isZip(archive) && process.platform !== 'win32'
  if (result.exitCode !== 0 && !excludedNothing)
    throw new Error(
      `Unpacking ${archive} failed: ${result.stderr.toString().trim() || `exit ${result.exitCode}`}`,
    )
}
