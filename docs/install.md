# Install

All archives need **Node.js 20 or newer** (Linux Node.js inside WSL). Git, npm
and compilation are only needed to build from source.

## One line

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/jrame/browser-cli/main/get.ps1 | iex
```

macOS, Linux and WSL:

```sh
curl -fsSL https://raw.githubusercontent.com/jrame/browser-cli/main/get.sh | sh
```

The macOS archive is built separately and may be added after a release, or be
missing from it. The script then fails: choose a version that has
`browser-macos.tar.gz` in [Releases](https://github.com/jrame/browser-cli/releases),
or [build from source](#from-source).

The script downloads the latest release and its checksum, verifies it, runs the
installer of the archive and deletes the download. Set `BROWSER_CLI_VERSION`
(for example `0.1.22-atml.5`) to install a specific version. To pass installer
options:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/jrame/browser-cli/main/get.ps1))) -SkipBrowsers
```

```sh
curl -fsSL https://raw.githubusercontent.com/jrame/browser-cli/main/get.sh | sh -s -- --skip-browsers
```

## From a downloaded archive

Download `browser-windows.zip`, `browser-linux.tar.gz` or `browser-macos.tar.gz`
and its `.sha256` file from [Releases](https://github.com/jrame/browser-cli/releases).

Windows, from the directory containing the downloaded files:

```powershell
$expected = ((Get-Content .\browser-windows.zip.sha256) -split '\s+')[0]
if ((Get-FileHash .\browser-windows.zip -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch' }
Expand-Archive .\browser-windows.zip -DestinationPath .\browser-release
cd .\browser-release\browser-windows
.\install.ps1
$env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
browser --help
```

macOS, Linux and WSL, from the directory containing the downloaded files
(`browser-macos` instead of `browser-linux` on macOS, and `shasum -a 256 -c`):

```sh
sha256sum -c browser-linux.tar.gz.sha256
tar -xzf browser-linux.tar.gz
cd browser-linux
sh install.sh
export PATH="$HOME/.local/bin:$PATH"
browser --help
```

Installers copy the application to `%LOCALAPPDATA%\browser-cli` on Windows or
`~/.local/share/browser-cli` elsewhere, and create a launcher in `~/.local/bin`.
Installers do not change PATH or shell profiles: when the launcher directory is
not in PATH, they print the command that adds it for new terminals. The extracted archive can be deleted after installation.

Chromium and Firefox are downloaded by default. For an offline CLI install or
to choose browsers later, use `.\install.ps1 -SkipBrowsers` or
`sh install.sh --skip-browsers`, then run `browser install-browser chromium`
and/or `browser install-browser firefox` when connected. Linux may also need
system libraries: run `browser install-browser --with-deps chromium` (and/or
`firefox`); installing system libraries may require sudo. WSL uses Linux
browsers; headed sessions require a graphical environment such as WSLg.

Custom locations: `.\install.ps1 -InstallDir C:\Tools\browser-cli -BinDir C:\Tools\bin`
or `sh install.sh --install-dir /path/to/browser-cli --bin-dir /path/to/bin`.
Close active sessions with `browser close-all` before installing a newer
release into the same location. Configuration and browser caches are separate
from the installed application.

## From source

Requires Node.js 20 or newer, npm and Git. The first build downloads pinned
Playwright sources and build dependencies.

```powershell
npm ci
npm run build
node .artifacts/playwright-core/cli.js install chromium firefox
npm link
browser --help
```

Without a global install, use `node browser.js` or `npm run browser --`.
Generated sources live under `.upstream/`, the compiled engine under
`.artifacts/` and build logs under `.logs/browser-cli/build/`.
