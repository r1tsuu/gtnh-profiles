#!/usr/bin/env bash
# Installs gtnh-profiles, the gtnhp command, on macOS or Linux, and updates it when run again:
#
#   curl -fsSL https://raw.githubusercontent.com/r1tsuu/gtnh-profiles/main/install.sh | bash
#
# It installs Bun if it is missing, clones the repository into ~/gtnh-profiles (GTNH_PROFILES_HOME picks another
# folder; it also holds the cache, servers and clients), links gtnhp into Bun's bin folder, and adds that folder and
# tab completion to the shell's startup file. Needs git.
#
# Everything is inside main, so a download cut short runs nothing.
set -euo pipefail

main() {
  local repository="${GTNH_PROFILES_REPO:-https://github.com/r1tsuu/gtnh-profiles.git}"
  local folder="${GTNH_PROFILES_HOME:-$HOME/gtnh-profiles}"

  command -v git >/dev/null || fail "needs git. Install it (on macOS: xcode-select --install), then run this again."

  export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
  export PATH="$BUN_INSTALL/bin:$PATH"
  if ! command -v bun >/dev/null; then
    say "Installing Bun"
    curl -fsSL https://bun.sh/install | bash
  fi
  local version
  version="$(bun --version)"
  local major="${version%%.*}" rest="${version#*.}"
  local minor="${rest%%.*}"
  if ((major < 1 || (major == 1 && minor < 4))); then
    fail "needs Bun 1.4 or later, and this is $version. Update it (bun upgrade), then run this again."
  fi

  if [ -d "$folder/.git" ]; then
    grep -q '"name": "gtnh-profiles"' "$folder/package.json" 2>/dev/null ||
      fail "$folder is another git repository. Set GTNH_PROFILES_HOME to another folder."
    say "Updating $folder"
    git -C "$folder" pull --ff-only --quiet
  elif [ -n "$(ls -A "$folder" 2>/dev/null)" ]; then
    fail "$folder already holds other files. Set GTNH_PROFILES_HOME to another folder."
  else
    say "Cloning into $folder"
    git clone --quiet "$repository" "$folder"
  fi

  say "Installing dependencies"
  (cd "$folder" && bun install --frozen-lockfile --silent && bun link >/dev/null)
  local bin
  bin="$(bun pm bin -g)"
  "$bin/gtnhp" --help >/dev/null || fail "gtnhp doesn't run from $bin"

  startup "$bin"
  say ""
  say "Installed gtnhp in $folder. Open a new terminal, then try: gtnhp list"
}

# Adds Bun's bin folder to PATH and turns on tab completion in the startup file of the user's shell, once.
startup() {
  local bin="$1" file completion
  case "$(basename "${SHELL:-}")" in
    zsh)
      file="$HOME/.zshrc"
      # compdef exists only after compinit. Without it, there is no completion to add to.
      completion='(( $+functions[compdef] )) && eval "$(gtnhp completion zsh)"'
      ;;
    bash)
      file="$HOME/.bashrc"
      completion='eval "$(gtnhp completion bash)"'
      ;;
    *)
      say "Add $bin to your PATH. Tab completion is for zsh and bash: gtnhp completion <zsh|bash>"
      return
      ;;
  esac
  if grep -q '^# gtnh-profiles$' "$file" 2>/dev/null; then return; fi
  say "Adding gtnhp to $file"
  {
    printf '\n# gtnh-profiles\n'
    printf 'case ":$PATH:" in *":%s:"*) ;; *) export PATH="%s:$PATH" ;; esac\n' "$bin" "$bin"
    printf '%s\n' "$completion"
  } >>"$file"
}

say() { printf '%s\n' "$*"; }
fail() {
  printf 'gtnh-profiles install: %s\n' "$*" >&2
  exit 1
}

main "$@"
