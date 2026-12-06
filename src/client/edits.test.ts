import { expect, test } from 'bun:test'
import {
  applyEdit,
  ProfileError,
  resourcePacksValue,
  setIni,
  setJson,
  setOptions,
} from './edits.ts'

test('options edits change only their keys and add missing ones at the end', () => {
  const text = 'version:1\r\nrenderDistance:8\r\nkey_key.sprint:29\r\n'
  expect(setOptions(text, { renderDistance: '12', clouds: 'false' })).toBe(
    'version:1\r\nrenderDistance:12\r\nkey_key.sprint:29\r\nclouds:false\r\n',
  )
  expect(setOptions('a:1', { b: '2' })).toBe('a:1\nb:2')
})

test('the resource pack list quotes names with spaces the way the game writes it', () => {
  const value = resourcePacksValue(['Faithful.zip', 'Glass UI - GTNH 2.9 Inventory Fix.zip'])
  expect(value).toBe(`["Faithful.zip","Glass UI - GTNH 2.9 Inventory Fix.zip"]`)
  expect(setOptions(`resourcePacks:["Old.zip"]\n`, { resourcePacks: value })).toBe(
    `resourcePacks:${value}\n`,
  )
})

test('JSON edits keep the indentation and fail when the file changed shape', () => {
  const text = `{\n    "quality": {\n        "radius": 3\n    }\n}\n`
  expect(setJson(text, { 'quality.radius': 2 })).toBe(
    `{\n    "quality": {\n        "radius": 2\n    }\n}\n`,
  )
  expect(() => setJson(text, { 'quality.missing': 2 })).toThrow(ProfileError)
  expect(() => setJson(text, { 'advanced.radius': 2 })).toThrow(ProfileError)
  expect(() => setJson(text, { 'quality.radius': '2' })).toThrow(ProfileError)
})

test('INI edits write values with colons as they are and add missing keys to the section', () => {
  const text = '[General]\nOverrideMemory=false\nname=gtnh\n\n[Other]\nx=1\n'
  expect(setIni(text, 'General', { OverrideMemory: 'true', JvmArgs: '-XX:+UseZGC' })).toBe(
    '[General]\nOverrideMemory=true\nname=gtnh\nJvmArgs=-XX:+UseZGC\n\n[Other]\nx=1\n',
  )
  expect(() => setIni(text, 'Missing', { a: '1' })).toThrow(ProfileError)
})

test('server-kind edits still apply', () => {
  expect(applyEdit('a=1\n', { kind: 'properties', path: 'x', values: { a: '2' } })).toBe('a=2\n')
  expect(
    applyEdit('general {\n    B:on=true\n}\n', {
      kind: 'cfg',
      path: 'x',
      category: ['general'],
      key: 'on',
      value: 'false',
    }),
  ).toBe('general {\n    B:on=false\n}\n')
})

test('a JSON edit that may create its file makes it with only its keys, and stays strict on an existing file', () => {
  const values = { 'quality.biome_blend_radius': 2, 'performance.cpu_render_ahead_limit': 2 }
  expect(setJson('', values, true)).toBe(
    '{\n  "quality": {\n    "biome_blend_radius": 2\n  },\n  "performance": {\n    "cpu_render_ahead_limit": 2\n  }\n}\n',
  )
  expect(() => setJson('{\n  "quality": {}\n}\n', values, true)).toThrow(ProfileError)
  expect(applyEdit('', { kind: 'json', path: 'x', create: true, values: { a: 1 } })).toBe(
    '{\n  "a": 1\n}\n',
  )
})

test('an options edit on a missing file writes just its keys', () => {
  expect(setOptions('', { renderDistance: '12', clouds: 'false' })).toBe(
    'renderDistance:12\nclouds:false\n',
  )
})

test("INI keys before any section header are Qt's [General], as in a downloaded instance.cfg", () => {
  const text = 'InstanceType=OneSix\nname=GTNH 2.9.2\nnotes=\n'
  expect(setIni(text, 'General', { name: 'mine', MaxMemAlloc: '8192' })).toBe(
    'InstanceType=OneSix\nname=mine\nnotes=\nMaxMemAlloc=8192\n',
  )
  expect(setIni('a=1\n\n[Other]\nb=2\n', 'General', { c: '3' })).toBe('a=1\nc=3\n\n[Other]\nb=2\n')
  expect(() => setIni(text, 'Other', { a: '1' })).toThrow(ProfileError)
})
