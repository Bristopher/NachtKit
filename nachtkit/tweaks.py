from __future__ import annotations

import copy
import os
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .state import DEFAULT_TUNING

try:
    import winreg
except ImportError:  # pragma: no cover
    winreg = None  # type: ignore[assignment]

DISPLAY_MODES = ("windowed", "fullscreen", "borderless")
KEY_LINE_RE = re.compile(r'^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"([^"]*)"', re.MULTILINE)
D3D_DLL = "d3dcompiler_46.dll"
D3D_BAK = "d3dcompiler_46.dll.nachtkit-bak"
APPCOMPAT_KEY = r"Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers"
FSOPT_FLAG = "DISABLEDXMAXIMIZEDWINDOWEDMODE"
GAMEDVR_KEY = r"Software\Microsoft\Windows\CurrentVersion\GameDVR"
GAMEDVR_CAPTURE = "AppCaptureEnabled"
GAMECONFIG_KEY = r"System\GameConfigStore"
GAMEDVR_ENABLED = "GameDVR_Enabled"


def default_tuning() -> dict[str, Any]:
    return copy.deepcopy(DEFAULT_TUNING)


def normalize_tuning(tuning: dict[str, Any] | None) -> dict[str, Any]:
    base = default_tuning()
    data = {**base, **(tuning or {})}

    def as_bool(key: str) -> bool:
        value = data.get(key, base[key])
        if isinstance(value, str):
            return value.strip().lower() in ("1", "true", "yes", "on")
        return bool(value)

    def as_int(key: str, low: int, high: int) -> int:
        try:
            value = int(data.get(key, base[key]))
        except (TypeError, ValueError):
            value = int(base[key])
        return max(low, min(high, value))

    out = {
        "fps_cap_enabled": as_bool("fps_cap_enabled"),
        "fps_cap": as_int("fps_cap", 0, 1000),
        "vsync": as_bool("vsync"),
        "display_mode": str(data.get("display_mode", base["display_mode"])).lower(),
        "worker_threads": as_int("worker_threads", 2, 4),
        "smooth_framerate": as_bool("smooth_framerate"),
        "max_frame_latency": as_int("max_frame_latency", 0, 4),
        "serialize_render": as_bool("serialize_render"),
        "restrict_graphics_options": as_bool("restrict_graphics_options"),
    }
    if out["display_mode"] not in DISPLAY_MODES:
        out["display_mode"] = "fullscreen"
    if not out["fps_cap_enabled"]:
        out["fps_cap"] = 0
    return out


def read_config_values(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    try:
        text = path.read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return {}
    values: dict[str, str] = {}
    for match in KEY_LINE_RE.finditer(text):
        values[match.group(1).lower()] = match.group(2)
    return values


def read_tuning(config_path: Path, fallback: dict[str, Any] | None = None) -> dict[str, Any]:
    base = normalize_tuning(fallback)
    values = read_config_values(config_path)
    if not values:
        return {**base, "_config_exists": False}

    def str_value(key: str, default: str) -> str:
        return values.get(key.lower(), default)

    def int_value(key: str, default: int) -> int:
        try:
            return int(str_value(key, str(default)))
        except (TypeError, ValueError):
            return default

    max_fps = int_value("MaxFPS", base["fps_cap"] if base["fps_cap_enabled"] else 0)
    display_num = str_value(
        "FullScreenMode", {"windowed": "0", "fullscreen": "1", "borderless": "2"}[base["display_mode"]]
    )
    display_mode = {"0": "windowed", "1": "fullscreen", "2": "borderless"}.get(
        display_num, base["display_mode"]
    )
    tuning = {
        "fps_cap_enabled": max_fps > 0,
        "fps_cap": max_fps if max_fps > 0 else base["fps_cap"],
        "vsync": str_value("Vsync", "0") == "1",
        "display_mode": display_mode,
        "worker_threads": int_value("WorkerThreads", base["worker_threads"]),
        "smooth_framerate": str_value("SmoothFramerate", "0") == "1",
        "max_frame_latency": int_value("MaxFrameLatency", base["max_frame_latency"]),
        "serialize_render": str_value("SerializeRender", "0") in ("1", "2", "true", "True"),
        "restrict_graphics_options": str_value("RestrictGraphicsOptions", "0") == "1",
    }
    tuning = normalize_tuning(tuning)
    if not tuning["fps_cap_enabled"]:
        tuning["fps_cap"] = max(max_fps, base["fps_cap"], 0) or base["fps_cap"]
    tuning["_config_exists"] = True
    return tuning


def tuning_to_config(tuning: dict[str, Any]) -> dict[str, str]:
    t = normalize_tuning(tuning)
    display = {"windowed": "0", "fullscreen": "1", "borderless": "2"}[t["display_mode"]]
    return {
        "MaxFPS": str(t["fps_cap"] if t["fps_cap_enabled"] else 0),
        "Vsync": "1" if t["vsync"] else "0",
        "FullScreenMode": display,
        "WorkerThreads": str(t["worker_threads"]),
        "SmoothFramerate": "1" if t["smooth_framerate"] else "0",
        "MaxFrameLatency": str(t["max_frame_latency"]),
        "SerializeRender": "2" if t["serialize_render"] else "0",
        "RestrictGraphicsOptions": "1" if t["restrict_graphics_options"] else "0",
    }


def _backup_name(prefix: str) -> str:
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    return f"{prefix}.bak-nachtkit-{stamp}"


def backup_config(config_path: Path, backups_dir: Path | None = None) -> Path | None:
    if not config_path.exists():
        return None
    name = _backup_name(config_path.name)
    beside = config_path.with_name(name)
    counter = 2
    while beside.exists():
        beside = config_path.with_name(f"{name}-{counter}")
        counter += 1
    shutil.copy2(config_path, beside)
    if backups_dir is not None:
        backups_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(config_path, backups_dir / beside.name)
    return beside


def apply_tuning(
    config_path: Path, tuning: dict[str, Any], backups_dir: Path | None = None
) -> dict[str, Any]:
    if not config_path.exists():
        raise FileNotFoundError("config.ini not found. Launch BO3 once so it creates players/config.ini")
    normalized = normalize_tuning(tuning)
    desired = tuning_to_config(normalized)
    raw_bytes = config_path.read_bytes()
    newline = "\r\n" if b"\r\n" in raw_bytes else "\n"
    text = raw_bytes.decode("utf-8-sig", errors="replace").replace("\r\n", "\n")
    backup = backup_config(config_path, backups_dir)
    old_values = read_config_values(config_path)
    changed: list[dict[str, str]] = []
    for key, new_value in desired.items():
        pattern = re.compile(rf'^(\s*{re.escape(key)}\s*=\s*)"[^"]*"', re.IGNORECASE | re.MULTILINE)
        match = pattern.search(text)
        old_value = old_values.get(key.lower())
        if match:
            if old_value == new_value:
                continue
            text = pattern.sub(lambda m, value=new_value: f'{m.group(1)}"{value}"', text, count=1)
            changed.append({"key": key, "old": old_value, "new": new_value})
        else:
            if not text.endswith("\n"):
                text += "\n"
            text += f'{key} = "{new_value}"\n'
            changed.append({"key": key, "old": None, "new": new_value})
    with open(config_path, "w", encoding="utf-8", newline=newline) as handle:
        handle.write(text)
    return {
        "changed": changed,
        "backup": str(backup) if backup else None,
        "tuning": normalized,
        "config_path": str(config_path),
    }


def list_backups(backups_dir: Path) -> list[Path]:
    if not backups_dir.is_dir():
        return []
    return sorted(
        (p for p in backups_dir.glob("config.ini.bak-nachtkit-*") if p.is_file()),
        key=lambda p: p.name,
        reverse=True,
    )


def restore_latest_backup(config_path: Path, backups_dir: Path) -> dict[str, Any]:
    backups = list_backups(backups_dir)
    if not backups:
        raise FileNotFoundError("No NachtKit config backups found")
    latest = backups[0]
    backup_current = backup_config(config_path, backups_dir) if config_path.exists() else None
    config_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(latest, config_path)
    return {"restored": latest.name, "previous": backup_current.name if backup_current else None}


# ---- d3dcompiler_46.dll rename ----


def d3dcompiler_status(game_dir: Path | None) -> dict[str, Any]:
    if game_dir is None:
        return {"state": "unavailable", "dll_path": None, "backup_path": None}
    dll = game_dir / D3D_DLL
    bak = game_dir / D3D_BAK
    if dll.exists():
        state = "present"
    elif bak.exists():
        state = "renamed"
    else:
        state = "missing"
    return {"state": state, "dll_path": str(dll), "backup_path": str(bak)}


def set_d3dcompiler_renamed(game_dir: Path, renamed: bool) -> dict[str, Any]:
    dll = game_dir / D3D_DLL
    bak = game_dir / D3D_BAK
    if renamed:
        if dll.exists():
            os.replace(dll, bak)
        elif not bak.exists():
            raise FileNotFoundError("d3dcompiler_46.dll was not found in the game folder")
    else:
        if bak.exists():
            if dll.exists():
                bak.unlink()
            else:
                os.replace(bak, dll)
        elif not dll.exists():
            raise FileNotFoundError("No d3dcompiler_46.dll or NachtKit backup was found")
    return d3dcompiler_status(game_dir)


# ---- Windows compatibility layers and Game Bar ----


def _read_reg(key_path: str, value_name: str) -> str | None:
    if winreg is None:
        return None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path) as handle:
            value, _kind = winreg.QueryValueEx(handle, value_name)
        return str(value) if value is not None else None
    except OSError:
        return None


def _write_reg(key_path: str, value_name: str, value: str) -> None:
    if winreg is None:
        return
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as handle:
        winreg.SetValueEx(handle, value_name, 0, winreg.REG_SZ, value)


def _delete_reg(key_path: str, value_name: str) -> None:
    if winreg is None:
        return
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as handle:
            winreg.DeleteValue(handle, value_name)
    except OSError:
        pass


def _read_dword(key_path: str, value_name: str) -> int | None:
    if winreg is None:
        return None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path) as handle:
            value, _kind = winreg.QueryValueEx(handle, value_name)
        return int(value)
    except (OSError, TypeError, ValueError):
        return None


def _write_dword(key_path: str, value_name: str, value: int) -> None:
    if winreg is None:
        return
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as handle:
        winreg.SetValueEx(handle, value_name, 0, winreg.REG_DWORD, int(value))


def layer_value_for_flag(existing: str | None, flag: str, enabled: bool) -> str | None:
    """Pure helper: add or remove one compatibility flag, keeping the rest of the layer string."""
    tokens = [t for t in (existing or "").split() if t]
    has_tilde = "~" in tokens
    rest = [t for t in tokens if t != "~" and t.upper() != flag.upper()]
    if enabled:
        rest.append(flag.upper())
        prefix = ["~"] if (has_tilde or rest) else []
        return " ".join(prefix + rest)
    if not rest:
        return None
    return " ".join((["~"] if has_tilde else []) + rest)


def fullscreen_opt_targets(game_dir: Path | None) -> list[Path]:
    if game_dir is None:
        return []
    return [game_dir / "BlackOps3.exe", game_dir / "t7x.exe"]


def fullscreen_opt_status(game_dir: Path | None) -> dict[str, Any]:
    targets = []
    for path in fullscreen_opt_targets(game_dir):
        value = _read_reg(APPCOMPAT_KEY, str(path))
        disabled = bool(value and FSOPT_FLAG.lower() in value.lower().split())
        targets.append({"path": str(path), "exists": path.exists(), "disabled": disabled})
    existing = [t for t in targets if t["exists"]]
    return {
        "disabled": bool(existing) and all(t["disabled"] for t in existing),
        "targets": targets,
    }


def set_fullscreen_optimizations(game_dir: Path, disabled: bool) -> dict[str, Any]:
    for path in fullscreen_opt_targets(game_dir):
        existing = _read_reg(APPCOMPAT_KEY, str(path))
        updated = layer_value_for_flag(existing, FSOPT_FLAG, disabled)
        if updated is None:
            _delete_reg(APPCOMPAT_KEY, str(path))
        else:
            _write_reg(APPCOMPAT_KEY, str(path), updated)
    return fullscreen_opt_status(game_dir)


def game_bar_status() -> dict[str, Any]:
    capture = _read_dword(GAMEDVR_KEY, GAMEDVR_CAPTURE)
    dvr = _read_dword(GAMECONFIG_KEY, GAMEDVR_ENABLED)
    disabled = capture == 0 and dvr == 0
    return {"disabled": disabled, "app_capture": capture, "game_dvr": dvr}


def set_game_bar_disabled(disabled: bool) -> dict[str, Any]:
    value = 0 if disabled else 1
    _write_dword(GAMEDVR_KEY, GAMEDVR_CAPTURE, value)
    _write_dword(GAMECONFIG_KEY, GAMEDVR_ENABLED, value)
    return game_bar_status()
