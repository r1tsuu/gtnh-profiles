/**
 * A typed builder for InGame Info XML's HUD layout, `config/InGameInfoXML/InGameInfo.xml`. Each function makes one of
 * the mod's values, and `layout` renders them as the XML the mod reads. The names are InGame Info XML 2.9.8's, from
 * its `Tag*` and `Value*` classes, so a misspelt variable, colour or operation fails `bun run typecheck`.
 */

/** InGame Info XML 2.9.8's variables, for `v` and inside `{…}` of a `text`. */
export type Variable =
  // Time.
  | 'abrfinedirection'
  | 'abrroughdirection'
  | 'airticks'
  | 'alive'
  | 'armor'
  | 'armorpoints'
  | 'biome'
  | 'biomeid'
  | 'burning'
  | 'chunkoffsetx'
  | 'chunkoffsetz'
  // Position.
  | 'chunkx'
  | 'chunkz'
  | 'day'
  | 'daytime'
  | 'difficulty'
  | 'difficultyid'
  | 'dimension'
  | 'dimensionid'
  | 'direction'
  | 'directionhud'
  | 'eating'
  | 'entitiesrendered'
  | 'entitiestotal'
  | 'exhaustion'
  | 'finedirection'
  | 'foodexhaustion'
  | 'foodlevel'
  | 'foodpoints'
  | 'foodsaturation'
  | 'fps'
  | 'gamemode'
  | 'gamemodeid'
  | 'gtnewore'
  | 'gtneworegenpattern'
  | 'hardcore'
  | 'health'
  | 'healthpoints'
  // The player.
  | 'humidity'
  | 'invisible'
  | 'invulnerable'
  | 'inwater'
  | 'light'
  | 'lightfeet'
  | 'lightnosun'
  | 'lightnosunfeet'
  | 'lightsun'
  | 'lightsunfeet'
  | 'loadedchunks'
  | 'localtemperature'
  | 'maxairticks'
  | 'maxfoodlevel'
  | 'maxfoodpoints'
  | 'maxhealth'
  | 'maxhealthpoints'
  | 'mctime12'
  | 'mctime24'
  | 'mctime'
  | 'mctimeh'
  | 'mctimem'
  | 'memfree'
  | 'memmax'
  | 'memtotal'
  | 'memused'
  | 'nextrain'
  | 'ping'
  | 'pingicon'
  | 'playerlevel'
  | 'raining'
  | 'resourcepack'
  | 'riding'
  | 'rltime12'
  | 'rltime24'
  | 'rltime'
  | 'roughdirection'
  | 'saturation'
  | 'score'
  | 'seed'
  | 'server'
  // The game.
  | 'serverip'
  | 'servername'
  | 'serverport'
  | 'slimes'
  | 'sneaking'
  | 'snowing'
  | 'speed'
  | 'speedx'
  | 'speedxz'
  | 'speedy'
  | 'speedz'
  | 'sprinting'
  | 'tcwarpperm'
  | 'tcwarpsticky'
  | 'tcwarptemp'
  // The world.
  | 'tcwarptotal'
  | 'temperature'
  | 'thundering'
  | 'time'
  | 'underwater'
  | 'username'
  | 'wet'
  | 'worldname'
  | 'worldsize'
  | 'worldsizemb'
  | 'worldtimetotal'
  | 'x'
  | 'xi'
  | 'xpcap'
  | 'xpthislevel'
  | 'xpuntilnext'
  | 'xr'
  | 'y'
  | 'yfeet'
  | 'yfeeti'
  // Thaumcraft and GregTech.
  | 'yfeetr'
  | 'yi'
  | 'yr'
  | 'z'
  | 'zi'
  | 'zr'

/** InGame Info XML's colours and styles, written `{name}` in a `text`. */
export type Format =
  | 'aqua'
  | 'black'
  | 'blue'
  | 'bold'
  | 'celeste'
  | 'charcoal'
  | 'cyan'
  | 'darkaqua'
  | 'darkblue'
  | 'darkcyan'
  | 'darkgray'
  | 'darkgreen'
  | 'darkpurple'
  | 'darkred'
  | 'diamond'
  | 'gold'
  | 'gray'
  | 'green'
  | 'indigo'
  | 'italic'
  | 'lightblue'
  | 'lightgray'
  | 'lightgreen'
  | 'lightpurple'
  | 'lightred'
  | 'lime'
  | 'magenta'
  | 'navy'
  | 'obfuscated'
  | 'orange'
  | 'pink'
  | 'purple'
  | 'random'
  | 'red'
  | 'reset'
  | 'salmon'
  | 'strikethrough'
  | 'turquoise'
  | 'underline'
  | 'violet'
  | 'white'
  | 'yellow'

/** Where a group of lines sits on the screen. Each anchor's offset is in `InGameInfoXML.cfg`. */
export type Anchor =
  | 'bottomcenter'
  | 'bottomleft'
  | 'bottomright'
  | 'middlecenter'
  | 'middleleft'
  | 'middleright'
  | 'topcenter'
  | 'topleft'
  | 'topright'

/** `op`'s comparisons. */
export type Comparison = 'eq' | 'ge' | 'gt' | 'le' | 'lt' | 'ne'

/** One of the mod's values: a tag name with its children, or a leaf holding text. */
export interface Node {
  tag: string
  children?: Node[]
  text?: string
}

/** A value, or plain text, which becomes a `str`. */
export type Value = Node | number | string

/** Text, where `{name}` is a variable or a format, such as `"{gray}Day {white}{day}"`. */
export type Text = string

const leaf = (tag: string, text: string): Node => ({ tag, text })
const node = (tag: string, ...children: Value[]): Node => ({ tag, children: children.map(toNode) })
const toNode = (value: Value): Node =>
  typeof value === 'string' ? str(value) : typeof value === 'number' ? num(value) : value

/** Text, with `{variable}` and `{format}` filled in by the mod. */
export const str = (text: Text) => leaf('str', text)
export const num = (value: number) => leaf('num', String(value))
/** A variable's value, for comparisons and arithmetic. */
export const v = (name: Variable) => leaf('var', name)

/** An item's icon by its registry name, such as `minecraft:clock`, with an optional damage value. */
export const icon = (item: string, damage?: number) =>
  node('icon', item, ...(damage === undefined ? [] : [num(damage)]))
export const concat = (...values: Value[]) => node('concat', ...values)

export const add = (a: Value, b: Value) => node('add', a, b)
export const sub = (a: Value, b: Value) => node('sub', a, b)
export const mul = (a: Value, b: Value) => node('mul', a, b)
export const div = (a: Value, b: Value) => node('div', a, b)
/** The remainder as a whole number, negative for a negative `a`, as Java's `%`. */
export const modi = (a: Value, b: Value) => node('modi', a, b)
export const round = (value: Value, digits = 0) => node('round', value, num(digits))

/** The first output whose threshold `value` passes, as in `op(v("fps"), "ge", [[60, "{green}"], [30, "{gold}"]])`. */
export function op(
  value: Value,
  comparison: Comparison,
  steps: [threshold: number, output: Value][],
  otherwise: Value = '',
) {
  return node(
    'op',
    comparison,
    value,
    ...steps.map(([threshold]) => num(threshold)),
    ...steps.map(([, output]) => output),
    otherwise,
  )
}

export const equal = (a: Value, b: Value) => node('equal', a, b)
export const and = (...conditions: Value[]) => node('and', ...conditions)
export const or = (...conditions: Value[]) => node('or', ...conditions)
export const not = (condition: Value) => node('not', condition)
/** `then` when `condition` holds, else `otherwise`, or nothing. */
export const when = (condition: Value, then: Value, otherwise?: Value) =>
  node('if', condition, then, ...(otherwise === undefined ? [] : [otherwise]))

/** One HUD line: its values, side by side. */
export const line = (...values: Value[]) => node('line', ...values)

/** A group of lines at one anchor. */
export const lines = (at: Anchor, ...items: Node[]): Node & { at: Anchor } => ({
  ...node('lines', ...items),
  at,
})

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function render(item: Node & { at?: Anchor }, indent: string): string {
  const attributes = item.at ? ` at="${item.at}"` : ''
  if (item.text !== undefined)
    return item.text === ''
      ? `${indent}<${item.tag}/>`
      : `${indent}<${item.tag}>${escape(item.text)}</${item.tag}>`
  const children = (item.children ?? []).map((child) => render(child, `${indent}  `))
  return [`${indent}<${item.tag}${attributes}>`, ...children, `${indent}</${item.tag}>`].join('\n')
}

/** The whole `InGameInfo.xml`, for one or more groups of lines. */
export function layout(...groups: (Node & { at: Anchor })[]) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${render(node('config', ...groups), '')}\n`
}
