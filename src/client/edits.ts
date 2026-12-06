/**
 * A client profile: the mods, resource packs, shader packs, graphics settings and Prism settings it gives a player's
 * Prism instance of the pack, and pure functions for the kinds of file a client has that a server doesn't.
 * Like the server profile's edits, they keep everything else in the file and fail when the file's shape changed.
 */
import type { Jdk } from '../jdks.ts'
import {
  applyEdit as applyServerEdit,
  type CfgEdit,
  describeEdit as describeServerEdit,
  type DisabledMod,
  ProfileError,
  type PropertiesEdit,
} from '../server/edits.ts'

export { ProfileError }

/** A mod jar, resource pack or shader pack. One without `url` has no public download, so it comes from `--files` or the instance. */
export interface Pack {
  file: string
  sha256: string
  url?: string
  /** Where the link was found, for the next person updating it. */
  source?: string
  /** For a mod: other versions of it, disabled so only this one loads. Matched against jar file names. */
  replaces?: RegExp
}

/** `key:value` lines in Minecraft's `options.txt`. Missing keys are added, since the game writes only what it knows. */
export interface OptionsEdit {
  kind: 'options'
  path: string
  values: Record<string, string>
  /** Make the file with only these keys when it is missing. The game fills in the rest with its defaults. */
  create?: boolean
}

/** Keys in a JSON file, each a dotted path to a key that must already be there, such as `quality.biome_blend_radius`. */
export interface JsonEdit {
  kind: 'json'
  path: string
  values: Record<string, boolean | number | string>
  /**
   * Make the file with only these keys when it is missing, for a mod that reads a partial file and keeps its defaults
   * for the rest. An existing file must still have every key.
   */
  create?: boolean
}

/**
 * `key=value` lines in one `[section]` of an INI file, such as Prism's `instance.cfg`, written as they are. Prism's
 * values hold `:`, which a properties edit would escape. Missing keys are added to the section.
 */
export interface IniEdit {
  kind: 'ini'
  path: string
  section: string
  values: Record<string, string>
}

/** A server-kind edit, or a properties edit of a file the game makes only once a setting changes. */
export type ClientEdit =
  | CfgEdit
  | IniEdit
  | JsonEdit
  | OptionsEdit
  | (PropertiesEdit & { create?: boolean })

export interface ClientProfile {
  name: string
  /** A key that identifies the pack version the profile applies to, in the game folder. */
  pack: { path: string; key: string; value: string }
  /** The pack's official Prism/MultiMC client download, which `gtnhp client new` unpacks into a new instance. */
  client?: { url: string; sha256: string }
  /** Client mods the pack doesn't ship, added to `mods/`. */
  mods: Pack[]
  resourcePacks: Pack[]
  /** The resource packs to enable, by file, in `options.txt`'s order: lowest priority first, so the last wins. */
  enabledResourcePacks: string[]
  shaderPacks: Pack[]
  /** The shader pack to load, or none to turn shaders off. */
  shaderPack?: string
  disabledMods: DisabledMod[]
  /** Whole files in the game folder, such as a HUD layout built with `@gtnh-profiles/profiles/ingameinfo`. */
  files: { path: string; content: string }[]
  /** Edits to files in the game folder. */
  edits: ClientEdit[]
  /** Edits to files in the Prism instance folder, such as `instance.cfg`. The hidden client has none. */
  instanceEdits: ClientEdit[]
  /**
   * The pinned JDK Prism runs the game on, from this tool's cache (`<cache>/jdks`), the one the servers run on. Unset
   * means Java 25 where it is pinned for this system; `false` leaves Prism's own choice.
   */
  java?: Jdk | false
}

type Line = { text: string; ending: string }

function lines(text: string): Line[] {
  const result: Line[] = []
  for (const match of text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)) {
    if (match[0] === '' && match.index === text.length) break
    result.push({ text: match[1]!, ending: match[2]! })
  }
  return result
}

const join = (items: Line[]) => items.map((line) => line.text + line.ending).join('')

function usualEnding(items: Line[]) {
  const crlf = items.filter((line) => line.ending === '\r\n').length
  return crlf > items.length - crlf ? '\r\n' : '\n'
}

/** Appends lines after `index`, keeping a file without a final newline without one. */
function insertAfter(items: Line[], index: number, added: string[]) {
  if (!added.length) return items
  const ending = usualEnding(items)
  const entries = added.map((text) => ({ text, ending }))
  if (index >= 0) {
    entries.at(-1)!.ending = items[index]!.ending || ''
    items[index]!.ending = ending
  }
  return [...items.slice(0, index + 1), ...entries, ...items.slice(index + 1)]
}

/** Sets `key:value` lines in `options.txt`, adding missing keys at the end. */
export function setOptions(text: string, values: Record<string, string>) {
  const items = lines(text)
  const pending = new Map(Object.entries(values))
  for (const line of items) {
    const key = /^([^:]+):/.exec(line.text)?.[1]
    if (key === undefined || !pending.has(key)) continue
    line.text = `${key}:${pending.get(key)}`
    pending.delete(key)
  }
  return join(
    insertAfter(
      items,
      items.length - 1,
      [...pending].map(([key, value]) => `${key}:${value}`),
    ),
  )
}

/** `options.txt`'s `resourcePacks` value: a JSON list of file names, as the game writes it. */
export const resourcePacksValue = (files: string[]) => JSON.stringify(files)

/**
 * Sets keys in a JSON file by dotted path, keeping its indentation. A missing key means the file changed shape, unless
 * `create` is set and the file is missing (empty text): then it is made with just these keys.
 */
export function setJson(text: string, values: JsonEdit['values'], create = false) {
  const creating = create && text.trim() === ''
  const data = (creating ? {} : JSON.parse(text)) as Record<string, unknown>
  for (const [path, value] of Object.entries(values)) {
    const keys = path.split('.')
    let object: Record<string, unknown> = data
    for (const key of keys.slice(0, -1)) {
      if (creating && object[key] === undefined) object[key] = {}
      const next = object[key]
      if (!next || typeof next !== 'object' || Array.isArray(next))
        throw new ProfileError(`No object "${key}" on the way to "${path}"`)
      object = next as Record<string, unknown>
    }
    const last = keys.at(-1)!
    if (creating) {
      object[last] = value
      continue
    }
    if (!(last in object)) throw new ProfileError(`No key "${path}"`)
    if (typeof object[last] !== typeof value)
      throw new ProfileError(`"${path}" is a ${typeof object[last]}, not a ${typeof value}`)
    object[last] = value
  }
  if (creating) return `${JSON.stringify(data, null, 2)}\n`
  const indent = /^[{[]\r?\n([ \t]+)/.exec(text)?.[1] ?? '  '
  const ending = text.includes('\r\n') ? '\r\n' : '\n'
  const written = JSON.stringify(data, null, indent).replaceAll('\n', ending)
  return /\r?\n$/.test(text) ? written + ending : written
}

/**
 * Sets `key=value` lines in one INI section, as written, adding missing keys to the section's end. Keys before any
 * section header are in `[General]`, as Qt, and so Prism, reads them: an `instance.cfg` from a pack download has none.
 */
export function setIni(text: string, section: string, values: Record<string, string>) {
  let items = lines(text)
  // -1 is the header-less [General] at the top of the file.
  const start = items.findIndex((line) => line.text.trim() === `[${section}]`)
  if (start < 0 && section !== 'General') throw new ProfileError(`No [${section}] section`)
  let end = start + 1
  while (end < items.length && !/^\s*\[.*\]\s*$/.test(items[end]!.text)) end++
  let last = end - 1
  while (last > start && !items[last]!.text.trim()) last--
  const pending = new Map(Object.entries(values))
  for (let index = start + 1; index <= last; index++) {
    const key = /^([^=;#]+?)=/.exec(items[index]!.text)?.[1]
    if (key === undefined || !pending.has(key)) continue
    items[index]!.text = `${key}=${pending.get(key)}`
    pending.delete(key)
  }
  items = insertAfter(
    items,
    last,
    [...pending].map(([key, value]) => `${key}=${value}`),
  )
  return join(items)
}

/** The text an edit produces from a file's current text. */
export function applyEdit(text: string, edit: ClientEdit) {
  switch (edit.kind) {
    case 'options':
      return setOptions(text, edit.values)
    case 'json':
      return setJson(text, edit.values, edit.create)
    case 'ini':
      return setIni(text, edit.section, edit.values)
    default:
      return applyServerEdit(text, edit)
  }
}

/** A short description of what an edit sets, for reports. */
export function describeEdit(edit: ClientEdit) {
  switch (edit.kind) {
    case 'options':
    case 'json':
    case 'ini': {
      const prefix = edit.kind === 'ini' ? `[${edit.section}] ` : ''
      return (
        prefix +
        Object.entries(edit.values)
          .map(([key, value]) => `${key} = ${value}`)
          .join(', ')
      )
    }
    default:
      return describeServerEdit(edit)
  }
}
