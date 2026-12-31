# Downloads, verifies and installs the latest browser release:
#   irm https://raw.githubusercontent.com/jrame/browser-cli/main/get.ps1 | iex
# With options:
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/jrame/browser-cli/main/get.ps1))) -SkipBrowsers
# $env:BROWSER_CLI_VERSION = '0.1.22-atml.5' selects a version.
param(
    [string]$InstallDir,
    [string]$BinDir,
    [switch]$SkipBrowsers
)
# A child scope: with iex, preferences would otherwise leak into the session.
& {
    param($InstallDir, $BinDir, $SkipBrowsers)
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw 'Node.js 20 or newer is required. Install Node.js, then run this command again.'
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $releases = 'https://github.com/jrame/browser-cli/releases'
    $base = if ($env:BROWSER_CLI_DOWNLOAD_URL) { $env:BROWSER_CLI_DOWNLOAD_URL }
        elseif ($env:BROWSER_CLI_VERSION) { "$releases/download/v$($env:BROWSER_CLI_VERSION -replace '^v')" }
        else { "$releases/latest/download" }
    $work = Join-Path ([IO.Path]::GetTempPath()) ('browser-cli-' + [Guid]::NewGuid())
    New-Item -ItemType Directory $work | Out-Null
    try {
        $archive = Join-Path $work 'browser-windows.zip'
        Write-Host "Downloading $base/browser-windows.zip"
        Invoke-WebRequest -UseBasicParsing "$base/browser-windows.zip" -OutFile $archive
        Invoke-WebRequest -UseBasicParsing "$base/browser-windows.zip.sha256" -OutFile "$archive.sha256"
        $expected = ((Get-Content "$archive.sha256") -split '\s+')[0]
        if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch.' }
        Expand-Archive $archive -DestinationPath $work
        # Call Node.js directly: the execution policy can block script files.
        $installer = @((Join-Path $work 'browser-windows\scripts\install-release.cjs'))
        if ($InstallDir) { $installer += @('--install-dir', $InstallDir) }
        if ($BinDir) { $installer += @('--bin-dir', $BinDir) }
        if ($SkipBrowsers) { $installer += '--skip-browsers' }
        & node @installer
        if ($LASTEXITCODE -ne 0) { throw 'browser installation failed.' }
    } finally {
        Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    }
} $InstallDir $BinDir $SkipBrowsers
