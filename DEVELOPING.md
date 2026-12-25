# Developing NachtKit

This is for tinkering with the source. Friends who just want to use the app should download the release zip from [Releases](https://github.com/Bristopher/NachtKit/releases/latest) instead.

## Requirements

- Windows 10 or 11
- Python 3.12+ via [uv](https://docs.astral.sh/uv/)
- Node.js and [pnpm](https://pnpm.io/installation)
- Optional for packaging: `gh` (GitHub CLI) authenticated to the release repository

## Run from source

Install Python dependencies:

```powershell
uv sync --dev
```

Install frontend dependencies and build the interface:

```powershell
pnpm --dir frontend install
```

```powershell
pnpm --dir frontend build
```

Start the desktop app:

```powershell
uv run python -m nachtkit
```

For UI work without touching real game files, run the Vite dev server and open `http://127.0.0.1:5173`. It uses mock data and shows a Preview mode badge:

```powershell
pnpm --dir frontend dev
```

## Tests and checks

```powershell
uv run pytest
```

```powershell
uv run ruff check nachtkit tests
```

```powershell
pnpm --dir frontend build
```

The frontend build runs `tsc --noEmit` before Vite. The backend test suite covers Steam and workshop parsing, local map/mod import, disable and rollback, tuning, T7Patch and T7X installers, friend packs, diagnostics, shortcuts, release updates, jobs, the bridge server, launcher and API integration.

## Build a shareable exe

Close any running `NachtKit.exe` first, then:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-exe.ps1
```

Outputs:

- `dist\NachtKit\NachtKit.exe` with its support files (one-folder PyInstaller build, icon and date-time version info generated from `APP_VERSION`)
- `release\NachtKit-<version>-win64.zip`

## Cut and publish a release

Releases use date-time versions (`yyyy.MM.dd_HH.mm`) read from the local clock, for example `2026.12.24_22.52`. The release script updates `APP_VERSION` in `nachtkit\state.py` and `frontend\package.json`, rebuilds the frontend and exe zip, and with `-Publish` commits the version bump, tags `v<version>`, pushes `main` and the tag, and creates a GitHub release with the Windows zip attached.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\release.ps1
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Publish
```

The `-Publish` run expects a clean git working tree and a configured `origin` remote. Close NachtKit before running it.

## Source layout

- `nachtkit/`: Python backend
  - `app.py`: pywebview API bridge, jobs and launch orchestration
  - `state.py`: settings and state files in `%LOCALAPPDATA%\NachtKit` (or portable `NachtKit-data`)
  - `steam.py`, `workshop.py`, `workshop_browser.py`, `steamcmd.py`: Steam library discovery, Steam Web API, optional in-app Workshop window, SteamCMD
  - `library.py`: local maps/mods, workshop item layout, disable/enable, rollback
  - `packs.py`: friend invite packs
  - `patches.py`: T7Patch and T7X installers and config
  - `tweaks.py`, `system_info.py`: config.ini tuning, Windows/registry fixes, hardware detection and presets
  - `launcher.py`: overlay shutdown, launch order, CPU affinity watcher
  - `shortcuts.py`: Desktop and Start Menu `.lnk` handling
  - `updates.py`: GitHub release checks and self-update
  - `diagnostics.py`: redacted support bundles
  - `bridge.py`: localhost bridge and Tampermonkey userscript
  - `jobs.py`: serial background job queue
- `frontend/`: React 19 + TypeScript + Vite + Tailwind CSS 4 UI (`src/pages`, `src/components`, `src/mock.ts`, `src/api.ts`)
- `assets/`: app icon and README screenshots
- `scripts/`: `build-exe.ps1`, `release.ps1`
- `tests/`: pytest suites

## How the update flow works

1. `updates.check_for_update(repo)` calls `https://api.github.com/repos/<owner/repo>/releases/latest`.
2. The app compares the release version with `APP_VERSION` and shows release notes when newer.
3. `prepare_app_update` downloads the release Windows zip asset, verifies its SHA-256 when GitHub provides a digest, checks zip paths are safe to extract, and unpacks it under the tools folder.
4. `apply_app_update` writes a small batch updater, launches it detached and closes NachtKit. The updater waits for the exe to exit, copies the new files over the app folder, and starts the new exe.
5. On startup the new exe calls `shortcuts.refresh_existing()` so any existing Desktop or Start Menu shortcut now points to the updated app, still using one fixed `NachtKit.lnk` per location.

## Privacy notes for contributors

- Never commit local settings, logs, diagnostics, screenshots of a personal desktop or real machine names. Use `DEMO-PC`, `Player` and example paths in mock or test data.
- `NACHTKIT_DATA_DIR` overrides the app data folder for isolated tests.
- Do not commit `.env` files or tokens.
