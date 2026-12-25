# Builds a shareable one-folder Windows app with PyInstaller.
# Output: dist\NachtKit\NachtKit.exe (zip the whole dist\NachtKit folder for friends).
param(
    [switch]$SkipFrontend,
    [switch]$SkipZip
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$runningApp = Get-Process -Name NachtKit -ErrorAction SilentlyContinue
if ($runningApp) {
    throw 'NachtKit.exe is running. Close the app before building so the dist folder is not locked.'
}

if (-not $SkipFrontend -or -not (Test-Path 'frontend\dist\index.html')) {
    Write-Host 'Building the frontend...'
    pnpm --dir frontend install
    pnpm --dir frontend build
}

$version = (Select-String -Path 'nachtkit\state.py' -Pattern 'APP_VERSION = "([^"]+)"').Matches[0].Groups[1].Value
if (-not $version) { throw 'Could not read APP_VERSION from nachtk\state.py' }
$numberMatches = [regex]::Matches($version, '\d+') | ForEach-Object { [int]$_.Value }
$fileVerParts = @(0, 0, 0, 0)
if ($numberMatches.Count -ge 3) {
    $fileVerParts[0] = $numberMatches[0]
    $fileVerParts[1] = $numberMatches[1]
    $fileVerParts[2] = $numberMatches[2]
    if ($numberMatches.Count -ge 5) { $fileVerParts[3] = $numberMatches[3] * 100 + $numberMatches[4] }
    elseif ($numberMatches.Count -ge 4) { $fileVerParts[3] = $numberMatches[3] }
}
$fileVer = $fileVerParts -join ', '
New-Item -ItemType Directory -Force -Path 'build' | Out-Null
$versionInfoPath = Join-Path $root 'build\version_info.txt'
$versionInfo = @"
VSVersionInfo(
  ffi=FixedFileInfo(filevers=($fileVer), prodvers=($fileVer), mask=0x3F, flags=0x0, OS=0x40004, fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([
      StringTable('040904B0', [
        StringStruct('CompanyName', 'NachtKit'),
        StringStruct('FileDescription', 'NachtKit - Black Ops III launcher'),
        StringStruct('FileVersion', '$version'),
        StringStruct('InternalName', 'NachtKit'),
        StringStruct('OriginalFilename', 'NachtKit.exe'),
        StringStruct('ProductName', 'NachtKit'),
        StringStruct('ProductVersion', '$version')
      ])
    ]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"@
[IO.File]::WriteAllText($versionInfoPath, $versionInfo, [Text.UTF8Encoding]::new($false))
Write-Host "Building NachtKit $version..."
Write-Host 'Running PyInstaller (this can take a few minutes)...'
uv run --with pyinstaller pyinstaller `
    --noconfirm `
    --clean `
    --windowed `
    --name NachtKit `
    --icon 'assets/nachtkit.ico' `
    --version-file $versionInfoPath `
    --add-data 'frontend/dist;frontend/dist' `
    --collect-all webview `
    --collect-all pythonnet `
    --collect-all clr_loader `
    run_nachtkit.py

if (-not $SkipZip) {
    $release = Join-Path $root 'release'
    New-Item -ItemType Directory -Force -Path $release | Out-Null
    $zip = Join-Path $release "NachtKit-$version-win64.zip"
    if (Test-Path $zip) { Remove-Item $zip -Force }
    Compress-Archive -Path 'dist\NachtKit\*' -DestinationPath $zip -CompressionLevel Optimal
    Write-Host "Release zip: $zip"
}

Write-Host ''
Write-Host 'Done. Share the folder: dist\NachtKit\ (NachtKit.exe + its support files) or the zip in release\.'
