import { expect, test } from 'bun:test'
import { ProfileError, setCfgValue, setProperties, setRanks } from './edits.ts'

const cfg = [
  '# Configuration file',
  '',
  'caves {',
  '    # Must be true for caves to generate.',
  '    B:"Enable Caves"=true',
  '}',
  '',
  '"rivers and scenic lakes" {',
  '    S:"Lake Frequency Multiplier"=1.5',
  '    nested {',
  '        S:"Lake Frequency Multiplier"=9',
  '    }',
  '    S:list <',
  '        a',
  '     >',
  '}',
  '',
].join('\r\n')

test('sets a Forge config value only in its category and keeps the rest of the file', () => {
  const changed = setCfgValue(cfg, {
    category: ['rivers and scenic lakes'],
    key: 'Lake Frequency Multiplier',
    value: '1.0',
  })
  expect(changed).toBe(
    cfg.replace('S:"Lake Frequency Multiplier"=1.5', 'S:"Lake Frequency Multiplier"=1.0'),
  )
  expect(
    setCfgValue(changed, { category: ['caves'], key: 'Enable Caves', value: 'false' }),
  ).toContain('    B:"Enable Caves"=false\r\n')
})

test('replaces the entries of a Forge config list and skips lists when looking for plain keys', () => {
  const generators = [
    'general {',
    '    S:"World Generator"=RWG2_CONTINENTS',
    '',
    '    S:"World Generator Whitelist" <',
    '        flat',
    '        RWG',
    '        RWG2_CONTINENTS',
    '     >',
    '}',
    '',
  ].join('\n')
  const changed = setCfgValue(
    setCfgValue(generators, { category: ['general'], key: 'World Generator', value: 'RTG' }),
    { category: ['general'], key: 'World Generator Whitelist', value: ['flat', 'RTG'] },
  )
  expect(changed).toBe(
    generators
      .replace('=RWG2_CONTINENTS', '=RTG')
      .replace('        RWG\n        RWG2_CONTINENTS\n', '        RTG\n'),
  )
  expect(() =>
    setCfgValue(generators, { category: ['general'], key: 'World Generator', value: ['RTG'] }),
  ).toThrow(ProfileError)
  expect(() =>
    setCfgValue(generators, {
      category: ['general'],
      key: 'World Generator Whitelist',
      value: 'RTG',
    }),
  ).toThrow(ProfileError)
  // A list entry that looks like a key is not one.
  expect(() =>
    setCfgValue('a {\n    S:list <\n        x=1\n     >\n}\n', {
      category: ['a'],
      key: 'x',
      value: '2',
    }),
  ).toThrow(ProfileError)
})

test('refuses a Forge config key the pack no longer has', () => {
  expect(() =>
    setCfgValue(cfg, { category: ['caves'], key: 'Enable Ravines', value: 'false' }),
  ).toThrow(ProfileError)
  expect(() =>
    setCfgValue(cfg, { category: ['lakes'], key: 'Enable Caves', value: 'false' }),
  ).toThrow(ProfileError)
})

test('sets and adds properties with Java escaping', () => {
  const text = '#Minecraft server properties\ndifficulty=3\nlevel-type=rwg\nmotd=GT\\:New Horizons'
  expect(
    setProperties(text, { difficulty: '1', 'level-type': 'RTG', 'op-permission-level': '4' }),
  ).toBe(
    '#Minecraft server properties\ndifficulty=1\nlevel-type=RTG\nmotd=GT\\:New Horizons\nop-permission-level=4',
  )
  expect(setProperties('a=1\r\n', { a: 'x:y' })).toBe('a=x\\:y\r\n')
})

test('sets and adds rank values inside one section and keeps a missing final newline', () => {
  const text =
    '[player]\npower: 1\nserverutilities.homes.max: 1\n\n[admin]\npower: 100\nserverutilities.homes.max: 1'
  expect(
    setRanks(text, 'admin', {
      'serverutilities.homes.max': '30000',
      'serverutilities.claims.decay': '0s',
    }),
  ).toBe(
    '[player]\npower: 1\nserverutilities.homes.max: 1\n\n[admin]\npower: 100\nserverutilities.homes.max: 30000\nserverutilities.claims.decay: 0s',
  )
  expect(setRanks('[admin]\npower: 100\n\n[vip]\npower: 20\n', 'admin', { decay: '0s' })).toBe(
    '[admin]\npower: 100\ndecay: 0s\n\n[vip]\npower: 20\n',
  )
  expect(() => setRanks(text, 'moderator', { power: '50' })).toThrow(ProfileError)
})
