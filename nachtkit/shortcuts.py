"""Desktop and Start Menu shortcuts for the current user (no admin needed)."""

from __future__ import annotations

import ctypes
import json
import os
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any

SHORTCUT_NAME = "NachtKit.lnk"
DESCRIPTION = "NachtKit - Black Ops III launcher"

_PS_SCRIPT = r"""
param(
  [string]$TargetPath,
  [string]$Arguments,
  [string]$WorkingDirectory,
  [string]$IconPath,
  [string]$Description,
  [string]$Paths
)
$ErrorActionPreference = 'Stop'
$ws = New-Object -ComObject WScript.Shell
foreach ($p in $Paths.Split('|')) {
  if (-not $p) { continue }
  $dir = Split-Path -Parent $p
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $sc = $ws.CreateShortcut($p)
  $sc.TargetPath = $TargetPath
  if ($Arguments) { $sc.Arguments = $Arguments }
  $sc.WorkingDirectory = $WorkingDirectory
  if (Test-Path $IconPath) { $sc.IconLocation = "$IconPath,0" }
  $sc.Description = $Description
  $sc.Save()
}
"""


def _known_folder(csidl: int, fallback: Path) -> Path:
    if os.name == "nt":
        try:
            buffer = ctypes.create_unicode_buffer(260)
            result = ctypes.windll.shell32.SHGetFolderPathW(None, csidl, None, 0, buffer)
            if result == 0 and buffer.value:
                return Path(buffer.value)
        except Exception:  # noqa: BLE001
            pass
    return fallback


def desktop_dir() -> Path:
    return _known_folder(0x10, Path.home() / "Desktop")


def start_menu_dir() -> Path:
    fallback = (
        Path(os.environ.get("APPDATA", str(Path.home())))
        / "Microsoft"
        / "Windows"
        / "Start Menu"
        / "Programs"
    )
    return _known_folder(0x02, fallback)


def shortcut_paths() -> dict[str, Path]:
    return {
        "desktop": desktop_dir() / SHORTCUT_NAME,
        "start_menu": start_menu_dir() / SHORTCUT_NAME,
    }


def target_info() -> dict[str, str]:
    if getattr(sys, "frozen", False):
        exe = Path(sys.executable).resolve()
        return {
            "target_path": str(exe),
            "arguments": "",
            "working_dir": str(exe.parent),
            "icon_path": str(exe),
        }
    root = Path(__file__).resolve().parent.parent
    python = Path(sys.executable).resolve()
    pythonw = python.with_name("pythonw.exe")
    target = pythonw if pythonw.exists() else python
    icon = root / "assets" / "nachtkit.ico"
    return {
        "target_path": str(target),
        "arguments": "-m nachtkit",
        "working_dir": str(root),
        "icon_path": str(icon if icon.exists() else target),
    }


def status() -> dict[str, Any]:
    paths = shortcut_paths()
    return {
        "desktop": paths["desktop"].exists(),
        "start_menu": paths["start_menu"].exists(),
        "paths": {"desktop": str(paths["desktop"]), "start_menu": str(paths["start_menu"])},
    }


def _run_shortcut_script(create: list[Path]) -> None:
    if not create:
        return
    info = target_info()
    temp_dir = Path(tempfile.gettempdir())
    script_path = temp_dir / f"nachtkit-shortcut-{uuid.uuid4().hex[:8]}.ps1"
    script_path.write_text(_PS_SCRIPT, encoding="utf-8")
    try:
        result = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(script_path),
                "-TargetPath",
                info["target_path"],
                "-Arguments",
                info["arguments"],
                "-WorkingDirectory",
                info["working_dir"],
                "-IconPath",
                info["icon_path"],
                "-Description",
                DESCRIPTION,
                "-Paths",
                "|".join(str(p) for p in create),
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode != 0:
            raise RuntimeError(
                result.stderr.strip() or result.stdout.strip() or "Could not create the shortcut"
            )
    finally:
        try:
            script_path.unlink()
        except OSError:
            pass


def refresh_existing() -> dict[str, Any]:
    """Rewrite any shortcut that already exists so updates keep pointing at the current exe.

    Missing shortcuts are never created here, and the fixed NachtKit.lnk name means
    repeated calls or app updates can never add duplicate Start Menu or Desktop entries.
    """
    paths = shortcut_paths()
    existing = [path for path in paths.values() if path.exists()]
    if existing:
        _run_shortcut_script(existing)
    return {"refreshed": [str(path) for path in existing], "status": status()}


def set_shortcuts(desktop: bool, start_menu: bool) -> dict[str, Any]:
    """Create the requested shortcuts and remove the ones that were switched off."""
    paths = shortcut_paths()
    create: list[Path] = []
    remove: list[Path] = []
    (create if desktop else remove).append(paths["desktop"])
    (create if start_menu else remove).append(paths["start_menu"])
    removed: list[str] = []
    for path in remove:
        try:
            if path.exists():
                path.unlink()
                removed.append(str(path))
        except OSError as exc:
            raise RuntimeError(f"Could not remove {path}: {exc}") from exc
    _run_shortcut_script(create)
    return {
        "status": status(),
        "created": [str(p) for p in create if p.exists()],
        "removed": removed,
    }


def describe_status(data: dict[str, Any] | None = None) -> str:
    info = data or status()
    return json.dumps(info)
