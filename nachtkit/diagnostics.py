"""Support bundle text: machine and app state with secrets redacted."""

from __future__ import annotations

import copy
import json
import platform
import sys
from typing import Any

from .state import APP_VERSION, utc_now


def _redact_state(state: dict[str, Any]) -> dict[str, Any]:
    data = copy.deepcopy(state)
    settings = data.get("settings") or {}
    settings.pop("t7patch", None)
    data["settings"] = settings
    t7 = data.get("t7patch") or {}
    config = t7.get("config")
    if isinstance(config, dict):
        config["networkpassword"] = "[redacted]" if config.get("networkpassword") else "[empty]"
    app = data.get("app") or {}
    app.pop("userscript_source", None)
    # Keep only the final job lines; script downloads are logged elsewhere.
    job = data.get("job") or {}
    current = job.get("current")
    if isinstance(current, dict):
        current["logs"] = list(current.get("logs") or [])[-20:]
    return data


def build_diagnostics(state: dict[str, Any], extra: dict[str, Any] | None = None) -> str:
    data = _redact_state(state)
    game = data.get("game") or {}
    library = data.get("library") or {}
    workshop = data.get("workshop") or {}
    tweaks = data.get("tweaks") or {}
    t7 = data.get("t7patch") or {}
    t7x = data.get("t7x") or {}
    t7x_remote = t7x.get("remote")
    lines = [
        "NachtKit diagnostics",
        f"Generated: {utc_now()}",
        f"App version: {APP_VERSION}",
        f"Platform: {platform.platform()}",
        f"Python: {sys.version.split()[0]}",
        "",
        "[machine]",
        json.dumps(data.get("system"), indent=2, ensure_ascii=False),
        "",
        "[game]",
        json.dumps(
            {
                "installed": game.get("installed"),
                "has_exe": game.get("has_exe"),
                "game_dir": game.get("game_dir"),
                "build_id": game.get("build_id"),
                "disk_free_gb": game.get("disk_free_gb"),
                "disk_space_warn": game.get("disk_space_warn"),
                "config_exists": game.get("config_exists"),
                "libraries": game.get("library_details"),
                "workshop_count": workshop.get("count"),
                "workshop_bytes": workshop.get("total_bytes"),
            },
            indent=2,
            ensure_ascii=False,
        ),
        "",
        "[library]",
        json.dumps(
            {
                "maps": [
                    {
                        "title": i.get("title"),
                        "relative_path": i.get("relative_path"),
                        "enabled": i.get("enabled"),
                        "size_bytes": i.get("size_bytes"),
                        "item_id": i.get("item_id"),
                        "update_available": i.get("update_available"),
                        "rollback_available": i.get("rollback_available"),
                    }
                    for i in library.get("maps", [])
                ],
                "mods": [
                    {
                        "title": i.get("title"),
                        "relative_path": i.get("relative_path"),
                        "enabled": i.get("enabled"),
                        "size_bytes": i.get("size_bytes"),
                        "item_id": i.get("item_id"),
                        "update_available": i.get("update_available"),
                        "rollback_available": i.get("rollback_available"),
                    }
                    for i in library.get("mods", [])
                ],
                "total_items": library.get("total_items"),
                "total_bytes": library.get("total_bytes"),
                "tracked_count": library.get("tracked_count"),
                "updates_available": library.get("updates_available"),
            },
            indent=2,
            ensure_ascii=False,
        ),
        "",
        "[protection]",
        json.dumps(
            {
                "t7patch": {
                    "installed": t7.get("installed"),
                    "version": t7.get("version"),
                    "update_available": t7.get("update_available"),
                    "config": t7.get("config"),
                    "checked_at": t7.get("checked_at"),
                },
                "t7x": {
                    "installed": t7x.get("installed"),
                    "update_available": t7x.get("update_available"),
                    "remote": t7x_remote if isinstance(t7x_remote, dict) else None,
                },
            },
            indent=2,
            ensure_ascii=False,
        ),
        "",
        "[tuning]",
        json.dumps(
            {
                "config_exists": tweaks.get("config_exists"),
                "tuning": tweaks.get("tuning"),
                "d3dcompiler": tweaks.get("d3dcompiler"),
                "fullscreen_opt": tweaks.get("fullscreen_opt"),
                "game_bar": tweaks.get("game_bar"),
                "launch": data.get("settings", {}).get("launch"),
                "launch_mode": data.get("settings", {}).get("launch_mode"),
            },
            indent=2,
            ensure_ascii=False,
        ),
        "",
        "[bridge]",
        json.dumps(data.get("bridge"), indent=2, ensure_ascii=False),
        "",
        "[recent activity]",
        json.dumps(data.get("activity"), indent=2, ensure_ascii=False),
        "",
        "[current job]",
        json.dumps((data.get("job") or {}).get("current"), indent=2, ensure_ascii=False),
    ]
    if extra:
        lines += ["", "[extra]", json.dumps(extra, indent=2, ensure_ascii=False, default=str)]
    return "\n".join(lines) + "\n"
