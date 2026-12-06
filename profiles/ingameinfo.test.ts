import { expect, test } from 'bun:test'
import { add, icon, layout, line, lines, op, v, when } from './ingameinfo.ts'
import { hud } from './clients/minimal-hud.ts'

test('a layout renders as the XML InGame Info XML reads', () => {
  expect(
    layout(
      lines(
        'topleft',
        line(
          icon('minecraft:clock'),
          ' {gray}Day ',
          add(v('day'), 1),
          when(v('daytime'), '{yellow}Day', '{blue}Night'),
        ),
      ),
    ),
  ).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<config>
  <lines at="topleft">
    <line>
      <icon>
        <str>minecraft:clock</str>
      </icon>
      <str> {gray}Day </str>
      <add>
        <var>day</var>
        <num>1</num>
      </add>
      <if>
        <var>daytime</var>
        <str>{yellow}Day</str>
        <str>{blue}Night</str>
      </if>
    </line>
  </lines>
</config>
`)
})

test("op lists its comparison, value, thresholds, outputs and fallback in the mod's order", () => {
  const rendered = layout(
    lines(
      'topright',
      line(
        op(v('fps'), 'ge', [
          [60, '{green}'],
          [0, '{red}'],
        ]),
      ),
    ),
  )
  const leaves = [...rendered.matchAll(/<(str|var|num)(?:>([^<]*)<\/\1>|\/>)/g)].map(
    (match) => `${match[1]}:${match[2] ?? ''}`,
  )
  expect(leaves).toEqual([
    'str:ge',
    'var:fps',
    'num:60',
    'num:0',
    'str:{green}',
    'str:{red}',
    'str:',
  ])
})

test('text is escaped', () => {
  expect(layout(lines('topleft', line('a < b & c')))).toContain('<str>a &lt; b &amp; c</str>')
})

test('the minimal HUD shows each value it promises, and its tags balance', () => {
  for (const name of ['day', 'daytime', 'tcwarptotal', 'fps', 'gtnewore', 'chunkx', 'chunkz'])
    expect(hud).toContain(`<var>${name}</var>`)
  for (const name of ['mctime24', 'xi', 'yfeeti', 'zi', 'humidity'])
    expect(hud).toContain(`{${name}}`)
  const opened = [...hud.matchAll(/<([a-z]+)[ >]/g)].length
  const closed = [...hud.matchAll(/<\/[a-z]+>/g)].length
  expect(opened).toBe(closed)
})
