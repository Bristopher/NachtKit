from __future__ import annotations

import os
import re
import shutil
from pathlib import Path
from typing import Any

try:
    import winreg
except ImportError:  # pragma: no cover - non-Windows fallback
    winreg = None  # type: ignore[assignment]

BO3_APP_ID = "311210"
DEFAULT_INSTALL_DIR = "Call of Duty Black Ops III"


def detect_steam_root() -> Path | None:
    """Read SteamPath from the current user's registry, then try common folders."""
    if winreg is not None:
        for hive, key in (
            (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
        ):
            try:
                with winreg.OpenKey(hive, key) as handle:
                    value, _ = winreg.QueryValueEx(handle, "SteamPath")
                path = Path(str(value).replace("/", "\\"))
                if path.exists():
                    return path
            except OSError:
                continue
    for candidate in (
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Steam",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Steam",
    ):
        if (candidate / "steamapps").exists():
            return candidate
    return None


def _unescape_vdf(value: str) -> str:
    return value.replace("\\\\", "\\")


def parse_library_folders(text: str) -> list[Path]:
    """Pull every "path" value out of libraryfolders.vdf."""
    paths: list[Path] = []
    for match in re.finditer(r'"path"\s+"((?:[^"\\]|\\.)*)"', text, flags=re.IGNORECASE):
        raw = _unescape_vdf(match.group(1))
        path = Path(raw)
        if path not in paths:
            paths.append(path)
    return paths


def parse_acf_entries(text: str) -> dict[str, str]:
    """Flat key/value pairs from an appmanifest or appworkshop ACF (top two levels are enough)."""
    entries: dict[str, str] = {}
    for match in re.finditer(r'^\s*"([^"]+)"\s+"([^"]*)"\s*$', text, flags=re.MULTILINE):
        entries.setdefault(match.group(1), match.group(2))
    return entries


def parse_workshop_acf_ids(text: str) -> list[str]:
    """Any bare quoted numeric key works as an item id in appworkshop_311210.acf."""
    ids: set[str] = set()
    for match in re.finditer(r'^\s*"(\d{5,})"\s*(?:\{|$)', text, flags=re.MULTILINE):
        ids.add(match.group(1))
    return sorted(ids)


def read_library_folders(steam_root: Path | None) -> list[Path]:
    if steam_root is None:
        return []
    vdf = steam_root / "steamapps" / "libraryfolders.vdf"
    libraries: list[Path] = []
    if vdf.exists():
        try:
            libraries = parse_library_folders(vdf.read_text(encoding="utf-8", errors="replace"))
        except OSError:
            libraries = []
    if steam_root not in libraries:
        libraries.insert(0, steam_root)
    return libraries


def _install_dir_from_acf(library: Path) -> tuple[Path, dict[str, str]] | None:
    acf = library / "steamapps" / f"appmanifest_{BO3_APP_ID}.acf"
    if not acf.exists():
        return None
    try:
        entries = parse_acf_entries(acf.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return None
    install_dir = entries.get("installdir") or DEFAULT_INSTALL_DIR
    game_dir = library / "steamapps" / "common" / install_dir
    return game_dir, entries


def _workshop_dir_for_library(library: Path) -> Path:
    return library / "steamapps" / "workshop" / "content" / BO3_APP_ID


def _workshop_acf_for_library(library: Path) -> Path:
    return library / "steamapps" / "workshop" / f"appworkshop_{BO3_APP_ID}.acf"


def _infer_library_from_game_dir(game_dir: Path) -> Path | None:
    parts = game_dir.parts
    for index, part in enumerate(parts):
        if part.lower() == "common" and index >= 2 and parts[index - 1].lower() == "steamapps":
            return Path(*parts[: index - 1])
    return None


def _disk_free_gb(path: Path | None) -> float | None:
    if path is None:
        return None
    probe = path
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    try:
        return round(shutil.disk_usage(probe).free / (1024**3), 1)
    except OSError:
        return None


def _library_details(libraries: list[Path]) -> list[dict[str, Any]]:
    details: list[dict[str, Any]] = []
    for library in libraries:
        has_bo3 = (_install_dir_from_acf(library) is not None) or (
            library / "steamapps" / "common" / DEFAULT_INSTALL_DIR / "BlackOps3.exe"
        ).exists()
        details.append(
            {
                "path": str(library),
                "exists": library.exists(),
                "has_bo3": has_bo3,
                "free_gb": _disk_free_gb(library),
            }
        )
    return details


def find_game(settings: dict[str, Any] | None = None) -> dict[str, Any]:
    """Locate BO3 across every Steam library, honouring an explicit settings override."""
    settings = settings or {}
    steam_root = detect_steam_root()
    libraries = read_library_folders(steam_root)

    override = (settings.get("game_dir") or "").strip()
    chosen_library: Path | None = None
    game_dir: Path | None = None
    acf_entries: dict[str, str] = {}
    installed_from_manifest = False

    if override:
        candidate = Path(override)
        if candidate.exists():
            game_dir = candidate
            chosen_library = _infer_library_from_game_dir(candidate)
        else:
            override = ""

    if game_dir is None:
        for library in libraries:
            found = _install_dir_from_acf(library)
            if found:
                candidate_dir, entries = found
                game_dir = candidate_dir
                acf_entries = entries
                chosen_library = library
                installed_from_manifest = True
                break
        if game_dir is None:
            for library in libraries:
                candidate = library / "steamapps" / "common" / DEFAULT_INSTALL_DIR
                if (candidate / "BlackOps3.exe").exists():
                    game_dir = candidate
                    chosen_library = library
                    installed_from_manifest = True
                    break

    if chosen_library is None and game_dir is not None:
        chosen_library = _infer_library_from_game_dir(game_dir)

    workshop_dir = _workshop_dir_for_library(chosen_library) if chosen_library else None
    if (workshop_dir is None or not workshop_dir.exists()) and libraries:
        for library in libraries:
            candidate = _workshop_dir_for_library(library)
            if candidate.exists():
                workshop_dir = candidate
                break

    workshop_acf = _workshop_acf_for_library(chosen_library) if chosen_library else None
    workshop_ids: list[str] = []
    if workshop_acf and workshop_acf.exists():
        try:
            workshop_ids = parse_workshop_acf_ids(workshop_acf.read_text(encoding="utf-8", errors="replace"))
        except OSError:
            workshop_ids = []

    game_dir_str = str(game_dir) if game_dir else None
    exe_path = game_dir / "BlackOps3.exe" if game_dir else None
    config_path = game_dir / "players" / "config.ini" if game_dir else None
    has_exe = bool(exe_path and exe_path.exists())
    installed = bool(game_dir and (has_exe or installed_from_manifest or game_dir.exists()))

    target_for_space = game_dir if game_dir and game_dir.exists() else (libraries[0] if libraries else None)
    disk_free_gb = _disk_free_gb(target_for_space)
    return {
        "steam_root": str(steam_root) if steam_root else None,
        "libraries": [str(p) for p in libraries],
        "library_details": _library_details(libraries),
        "installed": installed,
        "has_exe": has_exe,
        "game_dir": game_dir_str,
        "override": override,
        "exe_path": str(exe_path) if exe_path else None,
        "config_path": str(config_path) if config_path else None,
        "usermaps_dir": str(game_dir / "usermaps") if game_dir else None,
        "mods_dir": str(game_dir / "mods") if game_dir else None,
        "build_id": acf_entries.get("buildid"),
        "size_on_disk": _to_int(acf_entries.get("SizeOnDisk")),
        "workshop_dir": str(workshop_dir) if workshop_dir else None,
        "workshop_acf": str(workshop_acf) if workshop_acf else None,
        "workshop_acf_ids": workshop_ids,
        "disk_free_gb": disk_free_gb,
        "disk_required_gb": 100,
        "disk_space_warn": bool(disk_free_gb is not None and disk_free_gb < 100),
    }


def _to_int(value: Any) -> int | None:
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return None
