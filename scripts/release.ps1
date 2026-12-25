# Stamps NachtKit with a date-time version, builds the exe zip and optionally publishes a GitHub release.
# Usage:
#   .\scripts\release.ps1                  # stamp current local date/time + build zip
#   .\scripts\release.ps1 -Publish         # stamp + build + commit version + tag + push + GitHub release
#   .\scripts\release.ps1 -Version 2026.12.24_22.47 -Publish
param(
    [string]$Version = "",
    [switch]$NoBuild,
    [switch]$Publish,
    [string]$Notes = ""
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $Version) {
    $Version = Get-Date -Format 'yyyy.MM.dd_HH.mm'
}
if ($Version -notmatch '^\d{4}\.\d{2}\.\d{2}_\d{2}\.\d{2}$') {
    throw "Version must look like 2026.12.24_22.47 (yyyy.MM.dd_HH.mm)"
}

if ($Publish) {
    $dirty = git status --porcelain
    if ($dirty) {
        throw "Working tree is not clean. Commit your changes first, then run release -Publish."
    }
}

$statePath = Join-Path $root 'nachtkit\state.py'
$stateText = [IO.File]::ReadAllText($statePath)
$newState = $stateText -replace 'APP_VERSION = "[^"]+"', "APP_VERSION = `"$Version`""
if ($newState -notmatch "APP_VERSION = `"$([regex]::Escape($Version))`"") {
    throw 'Could not update APP_VERSION in nachtkit\state.py'
}
[IO.File]::WriteAllText($statePath, $newState, [Text.UTF8Encoding]::new($false))

$pkgPath = Join-Path $root 'frontend\package.json'
$pkgText = [IO.File]::ReadAllText($pkgPath)
$newPkg = $pkgText -replace '"version":\s*"[^"]+"', "`"version`": `"$Version`""
[IO.File]::WriteAllText($pkgPath, $newPkg, [Text.UTF8Encoding]::new($false))

Write-Host "NachtKit version set to $Version"
if (-not $NoBuild) {
    & (Join-Path $PSScriptRoot 'build-exe.ps1')
}

if ($Publish) {
    $zip = Join-Path $root "release\NachtKit-$Version-win64.zip"
    if (-not (Test-Path $zip)) {
        throw "Release zip missing: $zip"
    }
    git add nachtkit/state.py frontend/package.json
    git commit -m "Release NachtKit $Version"
    $tag = "v$Version"
    git tag $tag
    $branch = (git branch --show-current)
    git push origin $branch
    git push origin $tag
    if ($Notes) {
        gh release create $tag $zip --title "NachtKit $Version" --notes $Notes --latest
    } else {
        gh release create $tag $zip --title "NachtKit $Version" --generate-notes --latest
    }
    $repo = (gh repo view --json nameWithOwner -q .nameWithOwner)
    Write-Host "Published https://github.com/$repo/releases/tag/$tag"
} else {
    Write-Host "Built zip: release\NachtKit-$Version-win64.zip"
    Write-Host "Run with -Publish to commit, tag, push and create the GitHub release."
}
