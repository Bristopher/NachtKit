from __future__ import annotations

import copy
import json
import os
import sys
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

APP_NAME = "NachtKit"
APP_VERSION = "2026.12.24_23.29"
PORTABLE_MARKER = "portable.txt"

DEFAULT_TUNING: dict[str, Any] = {
    "fps_cap_enabled": True,
    "fps_cap": 120,
    "vsync": False,
    "display_mode": "fullscreen",
    "worker_threads": 2,
    "smooth_framerate": False,
    "max_frame_latency": 0,
    "serialize_render": False,
    "restrict_graphics_options": False,
}

DEFAULT_LAUNCH: dict[str, Any] = {
    "pin_affinity": True,
    "affinity_mask": "0xFF",
    "kill_overlays": True,
    "kill_processes": ["Discord.exe", "Overwolf.exe", "obs64.exe"],
}

DEFAULT_T7PATCH: dict[str, Any] = {
    "playername": "",
    "isfriendsonly": True,
    "autoinstallmods": False,
    "networkpassword": "",
}

DEFAULT_SETTINGS: dict[str, Any] = {
    "game_dir": "",
    "steamcmd_dir": "",
    "t7patch_dir": "",
    "storage_dir": "",
    "theme": "dark",
    "density": "comfortable",
    "motion": True,
    "bridge_enabled": True,
    "bridge_port": 53115,
    "launch_mode": "t7patch",
    "onboarding_done": False,
    "workshop_browser_enabled": False,
    "update_repo": "Bristopher/NachtKit",
    "update_manifest_url": "",
    "launch": copy.deepcopy(DEFAULT_LAUNCH),
    "tuning": copy.deepcopy(DEFAULT_TUNING),
    "t7patch": copy.deepcopy(DEFAULT_T7PATCH),
}


def utc_now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def app_base_dir() -> Path:
    """Folder holding the exe (frozen) or the project root (source run)."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def portable_mode() -> bool:
    if os.environ.get("NACHTKIT_PORTABLE") == "1" or "--portable" in sys.argv:
        return True
    try:
        return (app_base_dir() / PORTABLE_MARKER).exists()
    except OSError:
        return False


def data_dir() -> Path:
    override = os.environ.get("NACHTKIT_DATA_DIR")
    if override:
        base = Path(override)
    elif portable_mode():
        base = app_base_dir() / "NachtKit-data"
    else:
        local = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        base = Path(local) / APP_NAME
    base.mkdir(parents=True, exist_ok=True)
    return base


def deep_merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for key, value in (patch or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return copy.deepcopy(default)


def write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def _normalize_settings(settings: dict[str, Any]) -> dict[str, Any]:
    s = deep_merge(DEFAULT_SETTINGS, settings)
    if s.get("theme") not in ("dark", "light"):
        s["theme"] = "dark"
    if s.get("density") not in ("comfortable", "compact"):
        s["density"] = "comfortable"
    s["motion"] = bool(s.get("motion", True))
    s["bridge_enabled"] = bool(s.get("bridge_enabled", True))
    try:
        port = int(s.get("bridge_port", 53115))
    except (TypeError, ValueError):
        port = 53115
    s["bridge_port"] = min(65535, max(1024, port))
    if s.get("launch_mode") not in ("t7patch", "t7x", "vanilla"):
        s["launch_mode"] = "t7patch"
    s["onboarding_done"] = bool(s.get("onboarding_done", False))
    s["workshop_browser_enabled"] = bool(s.get("workshop_browser_enabled", False))
    for key in ("storage_dir", "update_manifest_url", "update_repo"):
        if not isinstance(s.get(key), str):
            s[key] = ""
    if not s["update_repo"].strip():
        s["update_repo"] = "Bristopher/NachtKit"
    launch = s["launch"]
    launch["pin_affinity"] = bool(launch.get("pin_affinity", True))
    launch["kill_overlays"] = bool(launch.get("kill_overlays", True))
    mask = launch.get("affinity_mask", "0xFF")
    try:
        launch["affinity_mask"] = f"0x{int(str(mask), 0):X}"
    except (TypeError, ValueError):
        launch["affinity_mask"] = "0xFF"
    procs = launch.get("kill_processes")
    if not isinstance(procs, list):
        procs = list(DEFAULT_LAUNCH["kill_processes"])
    launch["kill_processes"] = [str(p) for p in procs if str(p).strip()]
    for key in ("game_dir", "steamcmd_dir", "t7patch_dir"):
        if not isinstance(s.get(key), str):
            s[key] = ""
    return s


class Store:
    """Owns the two JSON files behind the app: settings.json and state.json."""

    def __init__(self, root: Path | None = None) -> None:
        self.root = (root or data_dir()).resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.settings_path = self.root / "settings.json"
        self.state_path = self.root / "state.json"
        self._lock = threading.RLock()
        self.settings = _normalize_settings(read_json(self.settings_path, {}))
        self.state = read_json(self.state_path, {})
        if not isinstance(self.state, dict):
            self.state = {}
        self.state.setdefault("tracked", {})
        self.state.setdefault("activity", [])
        self.state.setdefault("activity_seq", 0)
        self.state.setdefault("t7patch", {})
        self.state.setdefault("t7x", {})

    @property
    def storage_root(self) -> Path:
        raw = str(self.settings.get("storage_dir") or "").strip()
        path = Path(raw) if raw else self.root
        try:
            path.mkdir(parents=True, exist_ok=True)
        except OSError:
            path = self.root
            path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def tools_dir(self) -> Path:
        path = self.storage_root / "tools"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def backups_dir(self) -> Path:
        path = self.storage_root / "backups"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def logs_dir(self) -> Path:
        path = self.storage_root / "logs"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def save_settings(self) -> None:
        with self._lock:
            self.settings = _normalize_settings(self.settings)
            write_json_atomic(self.settings_path, self.settings)

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            self.settings = _normalize_settings(deep_merge(self.settings, patch or {}))
            write_json_atomic(self.settings_path, self.settings)
            return copy.deepcopy(self.settings)

    def get_settings(self) -> dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self.settings)

    def save_state(self) -> None:
        with self._lock:
            write_json_atomic(self.state_path, self.state)

    def add_activity(self, kind: str, text: str, level: str = "info") -> dict[str, Any]:
        with self._lock:
            seq = int(self.state.get("activity_seq", 0)) + 1
            self.state["activity_seq"] = seq
            entry = {"id": seq, "at": utc_now(), "kind": kind, "text": text, "level": level}
            activity = self.state.setdefault("activity", [])
            activity.append(entry)
            if len(activity) > 80:
                del activity[:-80]
            write_json_atomic(self.state_path, self.state)
            return entry

    def get_activity(self, limit: int = 12) -> list[dict[str, Any]]:
        with self._lock:
            return list(reversed(self.state.get("activity", [])[-limit:]))

    def get_tracked(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            return copy.deepcopy(self.state.get("tracked", {}))

    def set_tracked(self, item_id: str, entry: dict[str, Any]) -> None:
        with self._lock:
            self.state.setdefault("tracked", {})[str(item_id)] = entry
            self.save_state()

    def remove_tracked(self, item_id: str) -> None:
        with self._lock:
            self.state.setdefault("tracked", {}).pop(str(item_id), None)
            self.save_state()
