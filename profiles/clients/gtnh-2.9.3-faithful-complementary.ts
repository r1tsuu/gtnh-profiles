import type { ClientProfile } from 'gtnh-profiles'
import { hud } from './minimal-hud.ts'

/**
 * A GTNH 2.9.3 Prism instance on a desktop with a 12 GB GPU, a 20-core CPU and 32 GB of memory: Faithful x32 under
 * the GTNH UI and ore packs, Complementary Reimagined with 128-block shadows, and 8 GB with ZGC, which stops GTNH's
 * collection stutter. Each link is the pack's official download, from the GTNH wiki's Resource Packs page, the pack's
 * GitHub releases or Modrinth. Files with no public download come from `--files`. Packs and mods the profile doesn't
 * name are left alone.
 */
const github = 'https://github.com'
const modrinth = 'https://cdn.modrinth.com/data'

const profile: ClientProfile = {
  name: 'gtnh-2.9.3-faithful-complementary',
  pack: { path: 'config/DreamCoreMod.properties', key: 'displayedModpackVersion', value: '2.9.3' },
  client: {
    url: 'https://downloads.gtnewhorizons.com/Multi_mc_downloads/GT_New_Horizons_2.9.3_Java_17-26.zip',
    sha256: 'dab0362d995f99834b8a08ab97a5de416cb28e091acab49fd4defc2ac84581a1',
  },
  mods: [
    // Unlimited JourneyMap (cave mapping, radar, Nether/End mapping) instead of the pack's FairPlay jar.
    {
      file: 'journeymap-1.7.10-5.2.24-unlimited.jar',
      sha256: '3c4bd4824733917003c1fe0f808baef08cc0eb69fe9ba482b3efc34cb9d674e2',
      url: `${modrinth}/lfHFW1mp/versions/5DV1i9AV/journeymap-1.7.10-5.2.24-unlimited.jar`,
      replaces: /^journeymap-.*\.jar$/i,
    },
    {
      file: 'worldedit-1.0.2.jar',
      sha256: '0b1327662b816bae06d9d1c25c3eb2950d8a9f403a71fa9f15c2a10ba73b5dcc',
      url: `${github}/GTNewHorizons/worldedit-gtnh/releases/download/1.0.2/worldedit-1.0.2.jar`,
      replaces: /^worldedit-.*\.jar$/i,
    },
    // WorldEdit's selection outlines. It is on neither GitHub nor Modrinth, so it comes from CurseForge's CDN, where
    // file 2390420 is at files/2390/420/. CurseForge offers no stable public link otherwise.
    {
      file: 'WorldEditCuiFe-v1.0.7-mf-1.7.10-10.13.4.1566.jar',
      sha256: 'fafc2dc319b50018e63712cfd087f1f32c112443e37dbdc1c09bf84bd2bc514a',
      url: 'https://edge.forgecdn.net/files/2390/420/WorldEditCuiFe-v1.0.7-mf-1.7.10-10.13.4.1566.jar',
      source:
        'https://www.curseforge.com/minecraft/mc-mods/worldeditcui-forge-edition/files/2390420 (WorldEdit CUI Forge Edition by Hexosse)',
    },
    // Companion mods for Modernity: connected textures (MyCTMLib) and texture patching (Textures-Patcher).
    {
      file: 'myctmlib-1.6.2-292.jar',
      sha256: '4696735ea992a5d2fb228e27fa47d9152c98379dfcb57e3f85ea370c6688dd50',
      url: `${github}/GTNotLeisure/MyCTMLib/releases/download/1.6.2-292/myctmlib-1.6.2-292.jar`,
      replaces: /^myctmlib-.*\.jar$/i,
    },
    {
      file: 'Textures_Patcher-1.0.8-release-93de93f.jar',
      sha256: 'e8e0f23cacf190167832d9c6b8f36658e7e282dd64598995f7454aacbdb832b7',
      url: `${github}/ModernityGTNH/Textures-Patcher/releases/download/1.0.8/Textures_Patcher-1.0.8-release-93de93f.jar`,
      replaces: /^Textures_Patcher-.*\.jar$/i,
    },
  ],
  // Darkerer makes nights and caves pitch black. It ships with the pack, turned off here.
  disabledMods: [{ file: 'darkerer-1.1.0.jar' }],
  resourcePacks: [
    {
      file: 'GTNH-Faithful-x32.v2.2.0-Reupload.zip',
      sha256: '2b0863c4c3c31b25ce54d1060a62f0d38af258712951b6a1cef1b988a6b2fbe5',
      url: `${github}/Ethryan/GTNH-Faithful-Textures/releases/download/2.2.0/GTNH-Faithful-x32.v2.2.0-Reupload.zip`,
    },
    {
      file: 'Modernity-29x-2d265ed.zip',
      sha256: 'af8cc4dee95ff99650d329e353abf10431c2fcf6d780d1124291c01d65f2b908',
      url: `${github}/ModernityGTNH/Modernity-GTNH/releases/download/weekly-29x-2026-12-25/Modernity-29x-2d265ed.zip`,
    },
    {
      file: 'Modernity-GTNH-Dark-UI-2026-12-24.zip',
      sha256: 'd161706a8fc86f4a44727bfee99f2c314ec70cb0f6a6f4c99ae24575630e5b9a',
      url: `${github}/ModernityGTNH/Modernity-GTNH-Dark-UI/releases/download/weekly-2026-12-24/Modernity-GTNH-Dark-UI-2026-12-24.zip`,
    },
    {
      file: 'Realistic Sky GT New Horizons.zip',
      sha256: '7d006f8603e014acdf8ec0d15717039c6f3f4caec50984bfe9911ae3a7ba7981',
      source: 'the GTNH Discord',
    },
    {
      file: 'quieter-chests-0.5.zip',
      sha256: '943af4eac8fe5b59d30298e2cd690b5f3fb10badfea993754cd442a9bf40b206',
      url: `${github}/SkilledAlpaca/gtnh-quieter-chests/releases/download/v1.1/quieter-chests-0.5.zip`,
    },
    {
      file: 'GTNH-OutlinedOres.2.1.zip',
      sha256: '6bcfe0653d7d4c6994e39c232ac7f58f30f5368e13bc6ce5798d39f5cc15deb9',
      url: `${github}/Ranzuu/GTNH-OutlinedOres/releases/download/v2.1/GTNH-OutlinedOres.2.1.zip`,
    },
    {
      file: 'Glass.UI.v1.2.zip',
      sha256: '79a1ced6ee763cf417cbffa08dd431b0169bfb791611e5419ba1ebc256c4bdb9',
      url: `${github}/S4mpsa/Glass-UI/releases/download/v1.2/Glass.UI.v1.2.zip`,
    },
  ],
  // Keep default GTNH textures active by default; Faithful and Modernity stay installed for optional toggling.
  enabledResourcePacks: [
    'Realistic Sky GT New Horizons.zip',
    'quieter-chests-0.5.zip',
    'GTNH-OutlinedOres.2.1.zip',
    'Glass.UI.v1.2.zip',
  ],
  shaderPacks: [
    {
      file: 'ComplementaryReimagined_r5.10.zip',
      sha256: '4a61c33c87a7febe7ce898c51ca233683cd1d9854dd8fb7b0d039c88dec2fca2',
      url: `${modrinth}/HVnmMxH1/versions/RKfUB9VC/ComplementaryReimagined_r5.10.zip`,
    },
  ],
  shaderPack: 'ComplementaryReimagined_r5.10.zip',
  // InGame Info XML's HUD, cut down to year, day, time, position and ore chunks, humidity, warp and frame rate.
  files: [{ path: 'config/InGameInfoXML/InGameInfo.xml', content: hud }],
  edits: [
    // Replace GTNH's remote default server list with only the local server.
    {
      kind: 'cfg',
      path: 'config/defaultserverlist.cfg',
      category: ['general'],
      key: 'useURL',
      value: 'false',
    },
    {
      kind: 'cfg',
      path: 'config/defaultserverlist.cfg',
      category: ['general'],
      key: 'servers',
      value: ['127.0.0.1:25565|Local'],
    },
    // The HUD's offset from the top left corner, in GUI pixels: a little in from the edge, and above the pack's 50.
    {
      kind: 'cfg',
      path: 'config/InGameInfoXML.cfg',
      category: ['alignment'],
      key: 'topleft',
      value: '8 30',
    },
    // WAILA at the top centre, on a background at 60% opacity, with the block's icon beside its name. Its position is
    // in ten-thousandths of the screen.
    ...(
      [
        ['posx', '5000'],
        ['posy', '100'],
        ['alpha', '60'],
        ['showicon', 'true'],
      ] as const
    ).map(([key, value]) => ({
      kind: 'cfg' as const,
      path: 'config/Waila.cfg',
      category: ['general'],
      key: `waila.cfg.${key}`,
      value,
    })),
    {
      kind: 'options',
      path: 'options.txt',
      // The game writes it on the first start; until then the rest of it is the game's defaults.
      create: true,
      values: {
        renderDistance: '12',
        // Decreased: GregTech's machine and pollution particles cost CPU time in a big base.
        particles: '1',
        mipmapLevels: '4',
        anisotropicFiltering: '8',
        // The shader draws its own clouds.
        clouds: 'false',
        enableVsync: 'false',
        // Angelica's zoom on Left Ctrl, LWJGL key 29. Sprint shares the key, as the pack sets it.
        'key_angelica.keybind.zoom': '29',
        // Quieter all round, from 0 to 1: a big GregTech base's machines are loud at the game's full volume. No music.
        soundCategory_master: '0.22',
        soundCategory_music: '0.0',
        soundCategory_record: '0.28',
        soundCategory_weather: '0.32',
        soundCategory_block: '0.38',
        soundCategory_hostile: '0.32',
        soundCategory_neutral: '0.36',
        soundCategory_player: '0.33',
        soundCategory_ambient: '0.37',
      },
    },
    {
      kind: 'json',
      path: 'config/angelica-options.json',
      // Angelica writes it on the first start. It reads a partial file with its defaults for the rest, then rewrites it whole.
      create: true,
      values: {
        'quality.biome_blend_radius': 2,
        'performance.cpu_render_ahead_limit': 2,
      },
    },
    // Complementary's own settings, in the file Angelica keeps beside the pack once one changes.
    {
      kind: 'properties',
      path: 'shaderpacks/ComplementaryReimagined_r5.10.zip.txt',
      create: true,
      values: {
        shadowDistance: '128.0',
        LIGHTSHAFT_QUALI_DEFINE: '1',
        // Clearer water: underwater fog starts further away, and the surface is more see-through.
        WATER_FOG_MULT: '40',
        WATER_ALPHA_MULT: '60',
      },
    },
  ],
  instanceEdits: [
    {
      kind: 'ini',
      path: 'instance.cfg',
      section: 'General',
      values: {
        OverrideMemory: 'true',
        MinMemAlloc: '8192',
        MaxMemAlloc: '8192',
        OverrideJavaArgs: 'true',
        JvmArgs: '-XX:+UseZGC -XX:+AlwaysPreTouch -XX:+DisableExplicitGC',
      },
    },
  ],
}

export default profile
