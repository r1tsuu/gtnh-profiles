/**
 * A server profile: the changes it makes to a blank GTNH server, and pure functions that apply each kind of
 * change to a file's text. The functions keep everything else in the file, including comments, order and each line's
 * ending, and fail when the key they should change is missing, because that means the pack changed under the profile.
 */
import { ProfileError } from '../files.ts'

/** An added mod jar, fetched from its official download and checked against its hash. */
export interface Mod {
  file: string
  sha256: string
  url: string
  /** Other versions of the same mod, which are disabled so only this one loads. Matched against jar file names. */
  replaces?: RegExp
}

interface EditBase {
  path: string
}

/**
 * One key in a Forge configuration file, under a category path. A string is written as it appears after `=`. An
 * array replaces the entries of a list key such as `S:"World Generator Whitelist" < … >`.
 */
export interface CfgEdit extends EditBase {
  kind: 'cfg'
  category: string[]
  key: string
  value: string | string[]
}

/** A jar the pack ships that the profile turns off, the way launchers do: by adding `.disabled` to its name. */
export interface DisabledMod {
  file: string
}

/** Keys in a Java properties file such as `server.properties`. Missing keys are added. */
export interface PropertiesEdit extends EditBase {
  kind: 'properties'
  values: Record<string, string>
}

/** `key: value` lines in one `[section]` of ServerUtilities' `ranks.txt`. Missing keys are added to the section. */
export interface RanksEdit extends EditBase {
  kind: 'ranks'
  section: string
  values: Record<string, string>
}

export type Edit = CfgEdit | PropertiesEdit | RanksEdit

export interface Profile {
  name: string
  /** A key that identifies the pack version the profile applies to. */
  pack: { path: string; key: string; value: string }
  /** The pack's official dedicated server download, which `gtnh-profiles server new` unpacks. */
  server: { url: string; sha256: string }
  mods: Mod[]
  disabledMods: DisabledMod[]
  edits: Edit[]
}

export { ProfileError }

type Line = { text: string; ending: string }

function lines(text: string): Line[] {
  const result: Line[] = []
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g
  for (const match of text.matchAll(pattern)) {
    if (match[0] === '' && match.index === text.length) break
    result.push({ text: match[1]!, ending: match[2]! })
  }
  return result
}

const join = (items: Line[]) => items.map((line) => line.text + line.ending).join('')

/** The line ending most lines in the file use, for lines the profile adds. */
function usualEnding(items: Line[]) {
  const crlf = items.filter((line) => line.ending === '\r\n').length
  const lf = items.filter((line) => line.ending === '\n').length
  return crlf > lf ? '\r\n' : '\n'
}

const unquote = (name: string) => name.trim().replace(/^"(.*)"$/, '$1')

/**
 * Sets one value in a Forge configuration file, such as `B:"Enable Caves"=true` in the `caves` category, or replaces
 * the entries of a list key such as `S:"World Generator Whitelist" <`.
 */
export function setCfgValue(text: string, edit: Pick<CfgEdit, 'category' | 'key' | 'value'>) {
  let items = lines(text)
  const path: string[] = []
  let found = false
  const here = () => path.join('\u0000') === edit.category.join('\u0000')
  for (let index = 0; index < items.length; index++) {
    const line = items[index]!
    const trimmed = line.text.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const list = /^(\s*)([A-Z]:)?("[^"]*"|[^=<]+?)\s*<$/.exec(line.text)
    if (list) {
      let close = index + 1
      while (close < items.length && items[close]!.text.trim() !== '>') close++
      if (close === items.length)
        throw new ProfileError(`The list "${unquote(list[3]!)}" is not closed`)
      if (here() && unquote(list[3]!) === edit.key) {
        if (!Array.isArray(edit.value)) throw new ProfileError(`"${edit.key}" is a list`)
        const indent =
          items[index + 1] && index + 1 < close
            ? /^\s*/.exec(items[index + 1]!.text)![0]
            : `${list[1]}    `
        const entries = edit.value.map((value) => ({ text: indent + value, ending: line.ending }))
        items = [...items.slice(0, index + 1), ...entries, ...items.slice(close)]
        found = true
        index += entries.length
        continue
      }
      index = close
      continue
    }
    const open = /^(.+?)\s*\{$/.exec(trimmed)
    if (open) {
      path.push(unquote(open[1]!))
      continue
    }
    if (trimmed === '}') {
      path.pop()
      continue
    }
    const entry = /^(\s*)([A-Z]:)?("[^"]*"|[^=<]+?)=(.*)$/.exec(line.text)
    if (!entry || unquote(entry[3]!) !== edit.key || !here()) continue
    if (Array.isArray(edit.value)) throw new ProfileError(`"${edit.key}" is not a list`)
    line.text = `${entry[1]}${entry[2] ?? ''}${entry[3]}=${edit.value}`
    found = true
  }
  if (!found)
    throw new ProfileError(`No key "${edit.key}" in category "${edit.category.join(' / ')}"`)
  return join(items)
}

/** Escapes a value the way `java.util.Properties` writes it, for the characters servers use. */
const escapeProperty = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/=/g, '\\=')

/** Sets keys in a Java properties file, adding missing keys at the end. */
export function setProperties(text: string, values: Record<string, string>) {
  const items = lines(text)
  const pending = new Map(Object.entries(values))
  for (const line of items) {
    const entry = /^([^#!=:\s][^=:]*?)\s*[=:]\s*(.*)$/.exec(line.text)
    if (!entry || !pending.has(entry[1]!)) continue
    line.text = `${entry[1]}=${escapeProperty(pending.get(entry[1]!)!)}`
    pending.delete(entry[1]!)
  }
  if (!pending.size) return join(items)
  const ending = usualEnding(items)
  const added = [...pending].map(([key, value]) => ({
    text: `${key}=${escapeProperty(value)}`,
    ending,
  }))
  // The last added line takes the file's final ending, so a file without a final newline keeps none.
  if (items.length) {
    added.at(-1)!.ending = items.at(-1)!.ending
    items.at(-1)!.ending = ending
  }
  return join([...items, ...added])
}

/** Sets `key: value` lines in one section of ServerUtilities' `ranks.txt`, adding missing keys to its end. */
export function setRanks(text: string, section: string, values: Record<string, string>) {
  const items = lines(text)
  const start = items.findIndex((line) => line.text.trim() === `[${section}]`)
  if (start < 0) throw new ProfileError(`No [${section}] section`)
  let end = start + 1
  while (end < items.length && !/^\s*\[.*\]\s*$/.test(items[end]!.text)) end++
  // The section's last entry, before any blank lines that separate it from the next section.
  let last = end - 1
  while (last > start && !items[last]!.text.trim()) last--
  const pending = new Map(Object.entries(values))
  for (let index = start + 1; index <= last; index++) {
    const entry = /^(\s*)([^:#]+?):\s*(.*)$/.exec(items[index]!.text)
    if (!entry || !pending.has(entry[2]!)) continue
    items[index]!.text = `${entry[1]}${entry[2]}: ${pending.get(entry[2]!)}`
    pending.delete(entry[2]!)
  }
  const ending = usualEnding(items)
  const added = [...pending].map(([key, value]) => ({ text: `${key}: ${value}`, ending }))
  if (added.length) {
    // The new lines take the last entry's ending, and the last entry gets a normal one, so a file without a final
    // newline keeps none.
    added.at(-1)!.ending = items[last]!.ending
    items[last]!.ending = ending
    items.splice(last + 1, 0, ...added)
  }
  return join(items)
}

/** The text an edit produces from a file's current text. */
export function applyEdit(text: string, edit: Edit) {
  switch (edit.kind) {
    case 'cfg':
      return setCfgValue(text, edit)
    case 'properties':
      return setProperties(text, edit.values)
    case 'ranks':
      return setRanks(text, edit.section, edit.values)
  }
}

/** A short description of what an edit sets, for reports. */
export function describeEdit(edit: Edit) {
  switch (edit.kind) {
    case 'cfg': {
      const value = Array.isArray(edit.value) ? `<${edit.value.join(', ')}>` : edit.value
      return `${edit.category.join(' / ')} / ${edit.key} = ${value}`
    }
    case 'properties':
    case 'ranks': {
      const prefix = edit.kind === 'ranks' ? `[${edit.section}] ` : ''
      return (
        prefix +
        Object.entries(edit.values)
          .map(([key, value]) => `${key} = ${value}`)
          .join(', ')
      )
    }
  }
}
