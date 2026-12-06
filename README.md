# gtnh-profiles

Saved profiles for [GT New Horizons](https://www.gtnewhorizons.com/) servers and Prism Launcher instances. Make a new
server with your configuration in one command, and keep existing servers and clients matching it.

A profile is a TypeScript file that lists what it changes in a blank pack: mod jars to add (each checked by SHA-256),
jars to turn off, and individual keys in config files. Applying a profile changes only those keys and keeps
everything else in each file, including comments and line endings. It refuses a folder of another pack version, or a
key the pack no longer has, instead of guessing.

## Install

macOS or Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/r1tsuu/gtnh-profiles/main/install.sh | bash
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/r1tsuu/gtnh-profiles/main/install.ps1 | iex
```

The installer needs git. It installs [Bun](https://bun.sh) if it's missing, clones this repository into
`~/gtnh-profiles`, installs its dependencies, and links `gtnhp` (and its long name, `gtnh-profiles`) into `~/.bun/bin`.
It then puts that folder on your PATH and turns on tab completion in your shell's startup file. Run it again to
update. Set `GTNH_PROFILES_HOME` to install somewhere else; the folder also holds the cache, servers and clients.

### By hand

Needs [Bun](https://bun.sh) 1.4 or later.

```sh
git clone https://github.com/r1tsuu/gtnh-profiles
cd gtnh-profiles
bun install
bun link            # puts gtnh-profiles and its short alias gtnhp in ~/.bun/bin
```

Add `~/.bun/bin` to your PATH if it isn't already there.

Or run it in place with `bun src/cli.ts <command>`.

### Tab completion

Tab completes commands, flags and profile names (your own too), and leaves folders to your shell. The installer
turns it on; by hand, add one line to your shell's startup file:

| Shell      | File                         | Line                                                       |
| ---------- | ---------------------------- | ---------------------------------------------------------- |
| PowerShell | `$PROFILE`                   | `gtnhp completion powershell \| Out-String \| Invoke-Expression` |
| zsh        | `~/.zshrc`, after `compinit` | `eval "$(gtnhp completion zsh)"`                           |
| bash       | `~/.bashrc`                  | `eval "$(gtnhp completion bash)"`                          |

zsh completes only once `compinit` has run earlier in `~/.zshrc`, as frameworks such as Oh My Zsh do. Windows
PowerShell 5.1 doesn't complete a bare `-` or `--`; type a letter first, as in `--p<Tab>`.

## Make a new server

```sh
gtnhp list
gtnhp server new --profile gtnh-2.9.2-rtg-relaxed            # servers/gtnh-2.9.2-rtg-relaxed
gtnhp server start gtnh-2.9.2-rtg-relaxed

gtnhp server new survival --profile gtnh-2.9.2-rtg-relaxed --port 25566 --world World --memory 8G
gtnhp server new D:/servers/gtnh --profile gtnh-2.9.2-rtg-relaxed   # anywhere else, by path
```

Servers live in the repository's git-ignored `servers/` folder unless you give a path. With no folder, a server is
named after its profile; a bare name such as `survival` puts it in `servers/survival`. Every other server command
takes that name, which Tab completes, or a path. Set `GTNH_PROFILES_SERVERS` to keep the servers folder elsewhere.

`server new`:

1. downloads the pack's official server archive once into the cache and checks its SHA-256,
2. unpacks it into the folder (which must be new or empty), sets the port and world name, and accepts the Minecraft
   EULA,
3. starts the server once on a throwaway world, so every mod writes its config files,
4. applies the profile, keeping a backup of each file it replaces in `.profile-backups/<time>/`,
5. starts it again to generate your world with the profile's world generation (skip with `--no-generate`).

It writes `gtnh-profile.json` in the server folder with the profile name and heap size, so later commands need no
flags. Servers run on a pinned Java 25 that is downloaded into the cache on first use (on 64-bit Windows and Apple
Silicon; elsewhere the `java` on your PATH).

The cache is the repository's git-ignored `.cache/` folder, shared by every server and client. It keeps the ~570 MB
server archive, mod jars, client packs and the JDK, so later servers of the same pack need no download. Set
`GTNH_PROFILES_CACHE` or pass `--cache` to keep it elsewhere.

`--offline` makes a local test server: offline mode, listening only on `127.0.0.1`, with each whitelisted player and
operator also given their offline-mode UUID.

## Keep a server matching its profile

```sh
gtnhp server check survival            # lists every difference; exits 1 when there are any
gtnhp server apply survival            # the server must be stopped
gtnhp server apply ./old-server --profile gtnh-2.9.2-rtg-relaxed   # adopt a server made some other way
```

## Clients

A client profile sets up a Prism Launcher instance: mods, resource packs and a shader pack, which packs are enabled,
graphics settings, HUD layout, and Prism's memory, JVM arguments and Java.

### Make a new instance

```sh
gtnhp client new --profile gtnh-2.9.2-faithful-complementary --files ~/gtnh-files
gtnhp client new "GTNH alt" --profile gtnh-2.9.2-faithful-complementary --files ~/gtnh-files
gtnhp client launch gtnh-2.9.2-faithful-complementary --server 127.0.0.1:25565
```

`client new` downloads the pack's official Prism/MultiMC client once into the cache and checks its SHA-256, unpacks
it, and applies the profile, all in a staging folder. Then it moves the finished instance into the repository's
git-ignored `clients/` folder and links it into Prism's instances folder (a directory junction on Windows, a symbolic
link elsewhere), so it shows up in Prism under its name (restart Prism if it is open). The game doesn't need to have
run: the profile makes the settings files the game would write on its first start. The instance is named after the
profile unless you give a name.

Prism's instances folder comes from its settings (`InstanceDir` in `prismlauncher.cfg`); pass `--instances <folder>`
to use another. Set `GTNH_PROFILES_CLIENTS` to keep the instances somewhere other than `clients/`. Delete an instance
by deleting its folder in `clients/` and the link in Prism's instances folder, rather than from Prism, which may not
expect the link.

### Keep an instance matching its profile

```sh
gtnhp client check gtnh-2.9.2-faithful-complementary
gtnhp client apply gtnh   # one of Prism's own instances, by name
gtnhp client apply "C:/path/to/instance" --profile gtnh-2.9.2-faithful-complementary --files ~/gtnh-files
```

Client commands take an instance's name, from `clients/` or Prism's instances, which Tab completes, or a path to an
instance or a bare `.minecraft` folder. Close the game and Prism before `apply`: Prism writes `instance.cfg` back when
it closes. The profile remembers itself in the instance's `gtnh-profile.json`, so later commands need no `--profile`.

Every instance runs on the same pinned Java 25 as the servers, from the cache, unless its profile sets `java`. Packs and
mods download from their `url`: GitHub releases, Modrinth, or CurseForge's CDN (`edge.forgecdn.net/files/<first four
digits of the file ID>/<the rest>/<file>`, which needs no API key). Those with no public download go in a folder you
pass with `--files <folder>`. Each is still checked against its SHA-256.

## Your own profiles

Keep profiles of your own in any folder, laid out like [`profiles/`](profiles/):

```
my-profiles/
  servers/my-server.ts
  clients/my-laptop.ts
```

Each file's default export is one profile, typed with `import type { Profile, ClientProfile } from 'gtnh-profiles'`
(add `gtnh-profiles` as a dev dependency of the folder for editor types). A HUD layout can be built with
`@gtnh-profiles/profiles/ingameinfo`. Point the tool at the folder with `--profiles my-profiles`, or set
`GTNH_PROFILES_DIR`. Your profile names must differ from the built-in ones. See [profiles/README.md](profiles/README.md)
for what each built-in profile does and how to write one.

## Options

| Option                | Default                                   |                                       |
| --------------------- | ----------------------------------------- | ------------------------------------- |
| `--profiles <folder>` | `$GTNH_PROFILES_DIR`                      | your own profiles                     |
| `--cache <folder>`    | `$GTNH_PROFILES_CACHE`, else `.cache/` in this repository | downloads and JDKs, shared by all |
| `--jars <folder>`     |                                           | server mod jars to use before downloading |

Exit codes: 0 done or matching, 1 differences found (check) or the game didn't start (launch), 2 refused.

## Development

The repository is a Bun workspace with two packages:

- `gtnh-profiles` (the root): the CLI and the profile types, which it exports for profile packages.
- `@gtnh-profiles/profiles` ([`profiles/`](profiles/)): the built-in profiles, listed in
  [`profiles/index.ts`](profiles/index.ts), and the InGame Info XML HUD builder
  ([`profiles/ingameinfo.ts`](profiles/ingameinfo.ts)) they use. The CLI depends on it.

```sh
bun test
bun run typecheck
bun run format
```

## License

[MIT](LICENSE)
