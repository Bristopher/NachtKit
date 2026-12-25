@echo off
setlocal
cd /d "%~dp0"

where uv >nul 2>nul
if errorlevel 1 (
  echo NachtKit needs uv to run from source: https://docs.astral.sh/uv/getting-started/installation/
  echo Or use the packaged NachtKit.exe if you were given one.
  pause
  exit /b 1
)

if not exist "frontend\dist\index.html" (
  echo The frontend build is missing. Building it now...
  where pnpm >nul 2>nul
  if errorlevel 1 (
    echo pnpm is required to build the interface once: https://pnpm.io/installation
    pause
    exit /b 1
  )
  call pnpm --dir frontend install
  if errorlevel 1 exit /b 1
  call pnpm --dir frontend build
  if errorlevel 1 exit /b 1
)

uv run python -m nachtkit
