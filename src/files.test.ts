import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultCacheDirectory, download, ProfileError, repository, sha256 } from './files.ts'

const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const folder = () => mkdtempSync(join(tmpdir(), 'gtnh-files-'))

test('downloads a file once into the cache and reuses it while its hash matches', async () => {
  const cached = join(folder(), 'nested', 'a.jar')
  let calls = 0
  const fetcher = async () => {
    calls++
    return new Response('a jar')
  }
  expect(await download('https://example.test/a.jar', hash('a jar'), cached, fetcher)).toBe(cached)
  expect(await readFile(cached, 'utf8')).toBe('a jar')
  await download('https://example.test/a.jar', hash('a jar'), cached, fetcher)
  expect(calls).toBe(1)
  expect(await sha256(cached)).toBe(hash('a jar'))
})

test('refuses a download whose hash differs, or that fails, and keeps nothing of it', async () => {
  const cached = join(folder(), 'a.jar')
  const tampered = async () => new Response('not the jar')
  await expect(
    download('https://example.test/a.jar', hash('a jar'), cached, tampered),
  ).rejects.toThrow(/has SHA-256/)
  expect(existsSync(cached)).toBe(false)
  expect(existsSync(`${cached}.partial`)).toBe(false)
  const missing = async () => new Response('gone', { status: 404 })
  await expect(
    download('https://example.test/a.jar', hash('a jar'), cached, missing),
  ).rejects.toThrow(ProfileError)
})

test('a missing file has no hash', async () => {
  expect(await sha256(join(folder(), 'missing'))).toBeUndefined()
})

test("the cache is the repository's .cache, unless GTNH_PROFILES_CACHE moves it", async () => {
  expect(defaultCacheDirectory({ GTNH_PROFILES_CACHE: '/somewhere' })).toBe('/somewhere')
  expect(defaultCacheDirectory({})).toBe(join(import.meta.dir, '..', '.cache'))
  expect(existsSync(join(repository, 'package.json'))).toBe(true)
  expect(await readFile(join(repository, '.gitignore'), 'utf8')).toMatch(/^\/\.cache\/$/m)
})
