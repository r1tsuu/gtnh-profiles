# Installs gtnh-profiles, the gtnhp command, on Windows, and updates it when run again:
#
#   irm https://raw.githubusercontent.com/r1tsuu/gtnh-profiles/main/install.ps1 | iex
#
# It installs Bun if it is missing, clones the repository into ~\gtnh-profiles (GTNH_PROFILES_HOME picks another
# folder; it also holds the cache, servers and clients), links gtnhp into Bun's bin folder, and adds that folder to the
# user PATH and tab completion to $PROFILE. Needs git. Works in Windows PowerShell 5.1 and PowerShell 7.
#
# It runs as one script block, so a download cut short runs nothing, and it throws rather than exits, so it never
# closes the window it was pasted into.
& {
  $ErrorActionPreference = 'Stop'

  function Fail([string] $message) { throw "gtnh-profiles install: $message" }

  # Runs a native command and fails when it does.
  function Invoke-Native([string] $what, [scriptblock] $command) {
    & $command
    if ($LASTEXITCODE) { Fail "$what failed (exit code $LASTEXITCODE)" }
  }

  $repository = if ($env:GTNH_PROFILES_REPO) { $env:GTNH_PROFILES_REPO } else { 'https://github.com/r1tsuu/gtnh-profiles.git' }
  $folder = if ($env:GTNH_PROFILES_HOME) { $env:GTNH_PROFILES_HOME } else { Join-Path $HOME 'gtnh-profiles' }

  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Fail 'needs git. Install it (winget install --id Git.Git -e), open a new terminal, then run this again.'
  }

  $bunInstall = if ($env:BUN_INSTALL) { $env:BUN_INSTALL } else { Join-Path $HOME '.bun' }
  $env:Path = (Join-Path $bunInstall 'bin') + ';' + $env:Path
  if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
    Write-Host 'Installing Bun'
    # Bun's own installer, in its own process, as Bun documents it.
    Invoke-Native 'Installing Bun' { powershell -NoProfile -ExecutionPolicy Bypass -Command 'irm bun.sh/install.ps1 | iex' }
  }
  $version = (& bun --version).Trim()
  if ([version] ($version -split '-')[0] -lt [version] '1.4.0') {
    Fail "needs Bun 1.4 or later, and this is $version. Update it (bun upgrade), then run this again."
  }

  if (Test-Path (Join-Path $folder '.git')) {
    $package = Join-Path $folder 'package.json'
    if (-not ((Test-Path $package) -and (Select-String -Path $package -Pattern '"name": "gtnh-profiles"' -Quiet))) {
      Fail "$folder is another git repository. Set GTNH_PROFILES_HOME to another folder."
    }
    Write-Host "Updating $folder"
    Invoke-Native 'git pull' { git -C $folder pull --ff-only --quiet }
  } elseif ((Test-Path $folder) -and (Get-ChildItem -Force $folder | Select-Object -First 1)) {
    Fail "$folder already holds other files. Set GTNH_PROFILES_HOME to another folder."
  } else {
    Write-Host "Cloning into $folder"
    Invoke-Native 'git clone' { git clone --quiet $repository $folder }
  }

  Write-Host 'Installing dependencies'
  Push-Location $folder
  try {
    Invoke-Native 'bun install' { bun install --frozen-lockfile --silent }
    Invoke-Native 'bun link' { bun link | Out-Null }
  } finally {
    Pop-Location
  }
  $bin = (& bun pm bin -g).Trim()
  Invoke-Native 'gtnhp --help' { & (Join-Path $bin 'gtnhp') --help | Out-Null }

  # Bun's bin folder on the user PATH. The registry keeps it unexpanded, so %VARIABLES% in it stay as they are.
  $environment = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  try {
    $userPath = [string] $environment.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
    $entries = $userPath -split ';' | Where-Object { $_ } | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') }
    if ($entries -notcontains $bin.TrimEnd('\')) {
      Write-Host "Adding $bin to your PATH"
      $environment.SetValue('Path', (@($userPath.TrimEnd(';'), $bin) -join ';').TrimStart(';'), 'ExpandString')
      # Setting a variable this way tells open programs that the environment changed, so new terminals see the PATH.
      [Environment]::SetEnvironmentVariable('GTNH_PROFILES_INSTALL', '1', 'User')
      [Environment]::SetEnvironmentVariable('GTNH_PROFILES_INSTALL', $null, 'User')
    }
  } finally {
    $environment.Close()
  }

  # Tab completion, unless the execution policy would refuse to run $PROFILE at all. That is a new terminal's policy,
  # so not this process's, which `powershell -ExecutionPolicy Bypass` may have set. With none set, Windows' default is
  # Restricted.
  $policy = Get-ExecutionPolicy -List |
    Where-Object { $_.Scope -ne 'Process' -and $_.ExecutionPolicy -ne 'Undefined' } |
    Select-Object -First 1 -ExpandProperty ExecutionPolicy
  if (-not $policy) { $policy = 'Restricted' }
  if ("$policy" -in 'Restricted', 'AllSigned') {
    Write-Host "Tab completion needs `$PROFILE to run, which the $policy execution policy stops. To allow it:"
    Write-Host '  Set-ExecutionPolicy -Scope CurrentUser RemoteSigned'
    Write-Host 'then run this again.'
  } elseif (-not ((Test-Path $PROFILE) -and (Select-String -Path $PROFILE -Pattern '^# gtnh-profiles tab completion$' -Quiet))) {
    Write-Host "Adding tab completion to $PROFILE"
    New-Item -ItemType Directory -Force (Split-Path $PROFILE) | Out-Null
    $line = 'if (Get-Command gtnhp -ErrorAction SilentlyContinue) { gtnhp completion powershell | Out-String | Invoke-Expression }'
    Add-Content -Path $PROFILE -Encoding UTF8 -Value @('', '# gtnh-profiles tab completion', $line)
  }

  Write-Host ''
  Write-Host "Installed gtnhp in $folder. Open a new terminal, then try: gtnhp list"
}
