# @gtnh-profiles/profiles

The built-in profiles of [gtnh-profiles](../README.md), as their own package. Each file under `servers/` and
`clients/` is one profile, its default export, and [`index.ts`](index.ts) lists them all; a new profile is added there
to be built in. Names start with the GTNH version they apply to, then say what they do. A profile refuses a folder
of another pack version, so a new pack release gets a new file.

## Server profiles

### `gtnh-2.9.3-rtg-relaxed` (GTNH 2.9.3)

Same RTG + Climate Control and relaxed ruleset as `gtnh-2.9.2-rtg-relaxed`, updated for the 2.9.3 server pack (`rwg2-2.0.10.jar`) with Darkerer (`darkerer-1.1.0.jar`) also turned off.

### `gtnh-2.9.2-rtg-relaxed` (GTNH 2.9.2)

- **Terrain:** Realistic Terrain Generation with Climate Control, following the GTNH wiki's guide: the GTNH forks of
  RTG 1.2.1 and Climate Control 0.10.0 added, both RWG jars turned off, and RTG as the world type and the only
  generator besides flat. No caves; default lake and river shapes.
- **Rules:** GregTech pollution off, Random Things blood moons off, the Cloaking and Vengeance infernal mob modifiers
  off, difficulty Easy, operator permission level 4.
- **ServerUtilities:** `/home` and `/back` on, chunk claiming on, backups even with nobody online, and admins with
  30000 homes, claimed and loaded chunks, cross-dimension homes, offline chunk loading and no claim decay.
- **Mods:** WorldEdit 1.0.2 for GTNH.

Checked against the 2.9.2 server pack, where every key it edits is present. 2.9.2 defaults `level-type` to
`rwg2_continents`; the profile sets it to `RTG`.

## Client profiles

### `gtnh-2.9.3-faithful-complementary` (GTNH 2.9.3)

Same Complementary Reimagined shaders, graphics, sound, HUD, Prism settings and mods (with Darkerer turned off) as `gtnh-2.9.2-faithful-complementary`, starting from the official 2.9.3 Prism/MultiMC client download, swapping JourneyMap FairPlay for JourneyMap 5.2.24 Unlimited, installing Modernity (`Modernity-29x-2d265ed.zip`) and Modernity Dark UI (`Modernity-GTNH-Dark-UI-2026-12-24.zip`) with companion mods `myctmlib-1.6.2-292.jar` and `Textures_Patcher-1.0.8-release-93de93f.jar` (all base texture packs disabled by default so default textures stay active), and replacing the remote default server list with only the local server (`127.0.0.1:25565`).

### `gtnh-2.9.2-faithful-complementary` (GTNH 2.9.2)

Made for a desktop with a 12 GB GPU and 32 GB of memory.

- **Resource packs**, lowest priority first: Faithful x32 for GTNH, Realistic Sky, Quieter Chests, Outlined Ores,
  Glass UI and its GTNH 2.9 inventory fix.
- **Shaders:** Complementary Reimagined r5.10, with 128-block shadows, cheaper light shafts and clearer water.
- **Graphics:** render distance 12, fewer particles, mipmaps 4, 8x anisotropic filtering, no vanilla clouds, no
  vsync, biome blend radius 2; zoom on Left Ctrl.
- **Sound:** master volume 22%, every category turned down to about a third, and music off.
- **HUD:** [`minimal-hud.ts`](clients/minimal-hud.ts), an InGame Info XML layout with day and time, position, whether
  you stand in a GregTech ore vein chunk, humidity, Thaumcraft warp and frame rate, each coloured by its value; WAILA
  moved to the top centre.
- **Prism:** 8 GB heap with ZGC, on the pinned Java 25 the servers run on (every client's default).
- **New instances:** `gtnhp client new` starts from the official 2.9.2 Prism/MultiMC client download, pinned by
  SHA-256, and needs no first start: `options.txt` and `angelica-options.json` are made with just the profile's
  keys, and the game and Angelica fill in their defaults for the rest.
- **Mods:** WorldEdit 1.0.2 (turning off any other WorldEdit version) and WorldEdit CUI, from CurseForge's CDN;
  Darkerer turned off.

Realistic Sky and the Glass UI inventory fix come from the GTNH Discord and have no public download. Put them in a
folder and pass `--files <folder>`; each is still checked against its SHA-256.

## Writing a profile

Server profiles have the `Profile` type and client profiles the `ClientProfile` type, both imported from
`gtnh-profiles` (defined in [`src/server/edits.ts`](../src/server/edits.ts) and
[`src/client/edits.ts`](../src/client/edits.ts)). HUD layouts are built with [`ingameinfo.ts`](ingameinfo.ts), a typed builder for InGame Info XML's `InGameInfo.xml`, exported as `@gtnh-profiles/profiles/ingameinfo` for your own profiles too. The kinds of
edit:

| `kind`       | File                                     | Changes                                          |
| ------------ | ---------------------------------------- | ------------------------------------------------ |
| `cfg`        | Forge `.cfg`                             | one key under a category path, or a list's items |
| `properties` | Java `.properties`, `server.properties`  | keys, adding missing ones                        |
| `ranks`      | ServerUtilities `ranks.txt`              | keys in one `[section]`                          |
| `options`    | Minecraft `options.txt` (client)         | keys, adding missing ones                        |
| `json`       | JSON (client)                            | existing keys by dotted path                     |
| `ini`        | Prism `instance.cfg` (client)            | keys in one `[section]`                          |

A client profile names its pack's official client download in `client` for `client new`. Edits with `create: true`
make their file when it is missing, for settings the game writes on its first start. Mods name their `file`, `sha256`
and official `url`; `replaces` is a pattern for other versions of the same mod,
which are turned off so only the profile's loads. Leave out per-server identity, such as ports, world names and
whitelists: `server new` takes those as flags.
