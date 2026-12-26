import type { Profile } from 'gtnh-profiles'

/**
 * GTNH 2.9.3 with Realistic Terrain Generation and a relaxed ruleset. World generation follows the GTNH wiki's
 * Realistic Terrain Generation with Climate Control guide: the GTNH forks of both mods, the two RWG jars disabled, and
 * RTG as the world type, with no caves and default lakes and rivers. Pollution, blood moons, Darkerer and two infernal
 * mob modifiers are off, difficulty is Easy, and ServerUtilities gives admins home, back, chunk claims and chunk
 * loading without limits or decay. Per-installation identity, such as the port, the world name, the whitelist and
 * JourneyMap's world files, is never here.
 */
const profile: Profile = {
  name: 'gtnh-2.9.3-rtg-relaxed',
  pack: { path: 'config/DreamCoreMod.properties', key: 'displayedModpackVersion', value: '2.9.3' },
  server: {
    url: 'https://downloads.gtnewhorizons.com/ServerPacks/GT_New_Horizons_2.9.3_Server_Java_17-26.zip',
    sha256: '72f78c55df7fd0fb001e0125e127b5675b6400a2993f2626b7878a8de845b24f',
  },
  mods: [
    {
      file: 'RTG-1.2.1-GTNH.jar',
      sha256: 'cb63e4d1027097f55c5861617f32d531d905016326a94b05f28d4898762c712e',
      url: 'https://github.com/GTNewHorizons/Realistic-Terrain-Generation/releases/download/1.2.1-GTNH/RTG-1.2.1-GTNH.jar',
      replaces: /^RTG-.*\.jar$/i,
    },
    {
      file: 'ClimateControl-0.10.0-GTNH.jar',
      sha256: '91a70c9fd67b89b006e7dfd38990c12b21dba460207d11a61edb2813f43ca1aa',
      url: 'https://github.com/GTNewHorizons/Climate-Control/releases/download/0.10.0-GTNH/ClimateControl-0.10.0-GTNH.jar',
      replaces: /^ClimateControl-.*\.jar$/i,
    },
    {
      file: 'worldedit-1.0.2.jar',
      sha256: '0b1327662b816bae06d9d1c25c3eb2950d8a9f403a71fa9f15c2a10ba73b5dcc',
      url: 'https://github.com/GTNewHorizons/worldedit-gtnh/releases/download/1.0.2/worldedit-1.0.2.jar',
      replaces: /^worldedit-.*\.jar$/i,
    },
  ],
  // Loading RWG beside RTG can break biome placement, so the wiki has RWG turned off. Darkerer is also turned off.
  disabledMods: [
    { file: 'RWG-alpha-1.5.3.jar' },
    { file: 'rwg2-2.0.10.jar' },
    { file: 'darkerer-1.1.0.jar' },
  ],
  edits: [
    { kind: 'properties', path: 'server.properties', values: { 'level-type': 'RTG' } },
    {
      kind: 'cfg',
      path: 'config/defaultworldgenerator.cfg',
      category: ['general'],
      key: 'World Generator',
      value: 'RTG',
    },
    {
      kind: 'cfg',
      path: 'config/defaultworldgenerator.cfg',
      category: ['general'],
      key: 'World Generator Whitelist',
      value: ['flat', 'RTG'],
    },
    // Realistic Terrain Generation: no caves, and the default lake and river shapes.
    ...(
      [
        ['caves', 'Enable Caves', 'false'],
        ['rivers and scenic lakes', 'Lake Frequency Multiplier', '1.0'],
        ['rivers and scenic lakes', 'Lake Shore Irregularity', '1.0'],
        ['rivers and scenic lakes', 'Multiplier to River Bending', '1.0'],
        ['rivers and scenic lakes', 'River Frequency Multiplier', '1.0'],
        ['rivers and scenic lakes', 'River Width Multiplier', '1.0'],
      ] as const
    ).map(([category, key, value]) => ({
      kind: 'cfg' as const,
      path: 'config/RTG/rtg.cfg',
      category: [category],
      key,
      value,
    })),
    {
      kind: 'cfg',
      path: 'config/GregTech/Pollution.cfg',
      category: ['pollution'],
      key: 'Activate Pollution',
      value: 'false',
    },
    {
      kind: 'cfg',
      path: 'config/RandomThings.cfg',
      category: ['settings'],
      key: 'BloodMoonChance',
      value: '0.0',
    },
    {
      kind: 'cfg',
      path: 'config/InfernalMobs.cfg',
      category: ['general'],
      key: 'MM_Cloaking enabled',
      value: 'false',
    },
    {
      kind: 'cfg',
      path: 'config/InfernalMobs.cfg',
      category: ['general'],
      key: 'MM_Vengeance enabled',
      value: 'false',
    },
    // ServerUtilities keeps its settings outside config/.
    {
      kind: 'cfg',
      path: 'serverutilities/serverutilities.cfg',
      category: ['backups'],
      key: 'need_online_players',
      value: 'false',
    },
    {
      kind: 'cfg',
      path: 'serverutilities/serverutilities.cfg',
      category: ['commands'],
      key: 'back',
      value: 'true',
    },
    {
      kind: 'cfg',
      path: 'serverutilities/serverutilities.cfg',
      category: ['commands'],
      key: 'home',
      value: 'true',
    },
    {
      kind: 'cfg',
      path: 'serverutilities/serverutilities.cfg',
      category: ['world'],
      key: 'chunk_claiming',
      value: 'true',
    },
    {
      kind: 'ranks',
      path: 'serverutilities/server/ranks.txt',
      section: 'admin',
      values: {
        'serverutilities.claims.max_chunks': '30000',
        'serverutilities.chunkloader.max_chunks': '30000',
        'serverutilities.homes.max': '30000',
        'serverutilities.homes.cross_dim': 'true',
        'serverutilities.chunkloader.load_offline': 'true',
        'serverutilities.chunkloader.decay': '0s',
        'serverutilities.claims.decay': '0s',
      },
    },
    {
      kind: 'properties',
      path: 'server.properties',
      values: { difficulty: '1', 'op-permission-level': '4' },
    },
  ],
}

export default profile
