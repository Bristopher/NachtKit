from __future__ import annotations

import functools
import json
import os
import re
import shutil
import sys
import threading
import urllib.parse
import urllib.request
import webbrowser
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import diagnostics, launcher, packs, patches, shortcuts, updates, workshop, workshop_browser
from .bridge import BridgeServer, userscript_for_port
from .jobs import Job, JobManager
from .library import (
    DISABLED_DIRNAME,
    delete_rollback,
    find_workshop_items,
    import_item_dir,
    local_item_exists,
    rollback_local_item,
    safe_rmtree,
    scan_local_library,
    toggle_local_item,
)
from .state import APP_VERSION, PORTABLE_MARKER, Store, app_base_dir, portable_mode, utc_now
from .steam import find_game
from .steamcmd import clear_steamcmd_cache_item, download_workshop_item, ensure_steamcmd
from .system_info import (
    KNOWN_OVERLAYS,
    build_presets,
    detect_running_overlays,
    detect_system,
    list_running_processes,
)
from .tweaks import apply_tuning as apply_tuning_to_config
from .tweaks import (
    d3dcompiler_status,
    fullscreen_opt_status,
    game_bar_status,
    list_backups,
    normalize_tuning,
    read_tuning,
    restore_latest_backup,
    set_d3dcompiler_renamed,
    set_fullscreen_optimizations,
    set_game_bar_disabled,
)

ALLOWED_URL_HOSTS = {
    "github.com",
    "steamcommunity.com",
    "store.steampowered.com",
    "pcgamingwiki.com",
    "www.pcgamingwiki.com",
    "alterware.dev",
    "forum.alterware.dev",
    "docs.cbservers.xyz",
    "youtu.be",
    "www.youtube.com",
}
ALLOWED_JOB_KINDS = {
    "workshop_download",
    "workshop_download_batch",
    "workshop_import",
    "update_items",
    "t7patch_install",
    "t7x_install",
}


def api_method(fn: Callable[..., Any]) -> Callable[..., dict[str, Any]]:
    @functools.wraps(fn)
    def wrapper(self: Api, *args: Any, **kwargs: Any) -> dict[str, Any]:
        try:
            return {"ok": True, "data": fn(self, *args, **kwargs)}
        except Exception as exc:  # noqa: BLE001 - turned into a toast in the UI
            return {"ok": False, "error": str(exc)}

    return wrapper


class WorkshopWindowApi:
    """js_api exposed only to the optional in-app Workshop browser window."""

    def __init__(self, api: Api) -> None:
        self._api = api

    def download_item(self, url: str) -> dict[str, Any]:
        try:
            resolved = workshop.lookup_any(str(url or ""))
            if resolved["kind"] == "item":
                item = resolved["item"]
                job_id = self._api._submit_workshop_download(
                    item["id"], source="browser", title=f"Download {item['title']}"
                )
                return {"ok": True, "job_id": job_id, "message": f"Queued {item['title']} in NachtKit"}
            items = resolved.get("items") or []
            ids = [item["id"] for item in items if item.get("id")]
            if not ids:
                return {"ok": False, "error": "Nothing download-able was found on that page"}
            job_id = self._api._submit_workshop_download_batch(ids, source="browser")
            label = resolved.get("title") if resolved["kind"] == "collection" else f"{len(ids)} items"
            return {"ok": True, "job_id": job_id, "message": f"Queued {label} in NachtKit"}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)}


class Api:
    def __init__(self, store: Store | None = None, system: dict[str, Any] | None = None) -> None:
        self.store = store or Store()
        self.system = system or detect_system()
        self.jobs = JobManager(on_activity=self._on_job_activity)
        self._details_cache: dict[str, dict[str, Any]] = {}
        self.bridge: BridgeServer | None = None
        self._bridge_error: str | None = None
        self._window: Any = None
        self._workshop_window: Any = None
        self._prepared_update: dict[str, Any] | None = None

    def attach_window(self, window: Any) -> None:
        self._window = window

    # ---- helpers ----

    def _on_job_activity(self, kind: str, text: str, level: str) -> None:
        try:
            self.store.add_activity(kind, text, level)
        except Exception:  # noqa: BLE001
            pass

    def _game(self) -> dict[str, Any]:
        return find_game(self.store.get_settings())

    @staticmethod
    def _path_or_none(value: str | None) -> Path | None:
        return Path(value) if value else None

    def _require_game_dir(self) -> Path:
        game = self._game()
        if not game.get("installed") or not game.get("game_dir"):
            raise RuntimeError(
                "Black Ops III is not installed or its folder was not found. Set it in Settings."
            )
        return Path(str(game["game_dir"]))

    def _lookup_item(self, item_id: str) -> dict[str, Any]:
        item_id = workshop.parse_item_id(item_id) or ""
        if not item_id:
            raise workshop.WorkshopError("Invalid workshop item ID")
        cached = self._details_cache.get(item_id)
        if cached and cached.get("result") == 1:
            return cached
        item = workshop.lookup(item_id)
        self._details_cache[item_id] = item
        return item

    def _cached_details(self, ids: list[str]) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        missing: list[str] = []
        for raw in ids:
            item_id = workshop.parse_item_id(str(raw))
            if not item_id:
                continue
            if item_id in self._details_cache:
                out[item_id] = self._details_cache[item_id]
            else:
                missing.append(item_id)
        if missing:
            fetched = workshop.fetch_details(missing)
            for item_id, item in fetched.items():
                self._details_cache[item_id] = item
                out[item_id] = item
        return out

    # ---- bridge ----

    def _start_bridge(self) -> None:
        if self.bridge is not None:
            self.bridge.stop()
            self.bridge = None
        self._bridge_error = None
        settings = self.store.get_settings()
        if not settings.get("bridge_enabled", True):
            return
        try:
            server = BridgeServer(
                port=int(settings.get("bridge_port", 53115)),
                on_install=self._bridge_install,
                ping_info=self._bridge_ping,
            )
            server.start()
            self.bridge = server
        except Exception as exc:  # noqa: BLE001
            self._bridge_error = str(exc)

    def _bridge_ping(self) -> dict[str, Any]:
        current = self.jobs.snapshot().get("current")
        return {
            "busy": self.jobs.is_busy(),
            "job_kind": current["kind"] if current and current["state"] in ("queued", "running") else None,
            "job_id": current["id"] if current and current["state"] in ("queued", "running") else None,
        }

    def _bridge_install(self, item_id: str, source: str) -> dict[str, Any]:
        item = self._lookup_item(item_id)
        job_id = self._submit_workshop_download(item_id, source=source, title=f"Download {item['title']}")
        return {"job_id": job_id, "title": item["title"]}

    def get_bridge_info(self) -> dict[str, Any]:
        port = self.bridge.port if self.bridge else None
        base = f"http://127.0.0.1:{port}" if port else None
        return {
            "enabled": bool(self.store.get_settings().get("bridge_enabled", True)),
            "running": bool(self.bridge and port),
            "port": port,
            "requested_port": int(self.store.get_settings().get("bridge_port", 53115)),
            "error": self._bridge_error,
            "base_url": base,
            "install_url": f"{base}/nachtkit-workshop.user.js" if base else None,
            "script_url": f"{base}/nachtkit-workshop.user.js" if base else None,
        }

    # ---- local state ----

    @api_method
    def get_local_state(self) -> dict[str, Any]:
        settings = self.store.get_settings()
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        workshop_dir = self._path_or_none(game.get("workshop_dir"))
        tracked = self.store.get_tracked()

        library = (
            scan_local_library(game_dir, tracked)
            if game_dir
            else {"maps": [], "mods": [], "total_items": 0, "total_bytes": 0}
        )
        library["tracked_count"] = len(tracked)
        library["updates_available"] = sum(1 for item in tracked.values() if item.get("update_available"))

        workshop_items = find_workshop_items(workshop_dir)
        workshop_total = sum(int(i["size_bytes"]) for i in workshop_items)

        t7patch_info = patches.installed_t7patch(self.store)
        if t7patch_info["installed"]:
            t7patch_cfg = patches.get_t7patch_config_for_launch(self.store, t7patch_info)
        else:
            folder = self._path_or_none(settings.get("t7patch_dir"))
            on_disk = patches.read_t7patch_config(folder)
            t7patch_cfg = patches.normalize_patch_config({**settings.get("t7patch", {}), **(on_disk or {})})
        t7patch_latest = self.store.state.get("t7patch_latest")
        if t7patch_latest and t7patch_info["installed"]:
            installed_version = str(t7patch_info.get("version") or "")
            t7patch_info["update_available"] = bool(
                installed_version and str(t7patch_latest.get("version") or "") != installed_version
            )
        else:
            t7patch_info["update_available"] = False

        t7x_info = patches.installed_t7x(self.store, game_dir)
        t7x_remote = self.store.state.get("t7x_remote")
        update_t7x = False
        if t7x_remote and t7x_info["installed"]:
            remote_etag = str(t7x_remote.get("etag") or "")
            local_etag = str(t7x_info.get("etag") or "")
            remote_mod = str(t7x_remote.get("last_modified") or "")
            local_mod = str(t7x_info.get("last_modified") or "")
            if remote_etag and local_etag:
                update_t7x = remote_etag != local_etag
            elif remote_mod and local_mod:
                update_t7x = remote_mod != local_mod
        t7x_info["update_available"] = update_t7x

        config_path = self._path_or_none(game.get("config_path"))
        config_exists = bool(config_path and config_path.exists())
        tuning = (
            read_tuning(config_path, settings.get("tuning"))
            if (config_path and config_exists)
            else normalize_tuning(settings.get("tuning"))
        )
        tuning.pop("_config_exists", None)

        running = list_running_processes()
        overlays_running = detect_running_overlays(running)
        system_public = {**self.system, "overlays_running": overlays_running}

        d3d = d3dcompiler_status(game_dir)
        fsopt = fullscreen_opt_status(game_dir)
        game_bar = game_bar_status()
        backups = [p.name for p in list_backups(self.store.backups_dir)[:6]]

        return {
            "app": {
                "name": "NachtKit",
                "version": APP_VERSION,
                "data_dir": str(self.store.root),
                "storage_dir": str(self.store.storage_root),
                "portable": portable_mode(),
                "frozen": bool(getattr(sys, "frozen", False)),
                "hostname": self.system.get("hostname"),
                "shortcuts": shortcuts.status(),
                "userscript_source": userscript_for_port(self.bridge.port)
                if self.bridge and self.bridge.port
                else None,
            },
            "app_update": self.store.state.get("app_update"),
            "settings": settings,
            "game": {**game, "config_exists": config_exists},
            "library": library,
            "workshop": {
                "items": workshop_items,
                "total_bytes": workshop_total,
                "count": len(workshop_items),
                "acf_ids": game.get("workshop_acf_ids", []),
                "has_dir": bool(workshop_dir and workshop_dir.exists()),
            },
            "t7patch": {
                **t7patch_info,
                "config": t7patch_cfg,
                "latest": t7patch_latest,
                "checked_at": self.store.state.get("t7patch_checked_at"),
            },
            "t7x": {**t7x_info, "remote": t7x_remote},
            "tweaks": {
                "config_exists": config_exists,
                "tuning": tuning,
                "d3dcompiler": d3d,
                "fullscreen_opt": fsopt,
                "game_bar": game_bar,
                "backups": backups,
            },
            "system": system_public,
            "known_overlays": KNOWN_OVERLAYS,
            "presets": build_presets(self.system),
            "bridge": self.get_bridge_info(),
            "job": self.jobs.snapshot(),
            "activity": self.store.get_activity(14),
            "running": launcher.running_status(),
        }

    @api_method
    def get_library(self) -> dict[str, Any]:
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        tracked = self.store.get_tracked()
        library = (
            scan_local_library(game_dir, tracked)
            if game_dir
            else {"maps": [], "mods": [], "total_items": 0, "total_bytes": 0}
        )
        library["tracked_count"] = len(tracked)
        library["updates_available"] = sum(1 for item in tracked.values() if item.get("update_available"))
        return library

    @api_method
    def get_workshop_folder(self) -> dict[str, Any]:
        game = self._game()
        workshop_dir = self._path_or_none(game.get("workshop_dir"))
        items = find_workshop_items(workshop_dir)
        return {
            "items": items,
            "total_bytes": sum(int(i["size_bytes"]) for i in items),
            "count": len(items),
            "acf_ids": game.get("workshop_acf_ids", []),
            "has_dir": bool(workshop_dir and workshop_dir.exists()),
        }

    @api_method
    def get_workshop_details(self, ids: list[str]) -> dict[str, Any]:
        return self._cached_details(list(ids or []))

    def _decorate_pack_item(
        self, item: dict[str, Any], tracked: dict[str, Any], game_dir: Path | None
    ) -> dict[str, Any]:
        entry = tracked.get(item["id"])
        installed = bool(
            entry
            and game_dir
            and local_item_exists(game_dir, entry.get("relative_path"), bool(entry.get("disabled", False)))
        )
        return {**item, "tracked": entry, "installed": installed}

    @api_method
    def workshop_lookup(self, query: str) -> dict[str, Any]:
        resolved = workshop.lookup_any(query)
        tracked = self.store.get_tracked()
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        kind = resolved["kind"]
        if kind == "item":
            item = resolved["item"]
            self._details_cache[item["id"]] = item
            decorated = self._decorate_pack_item(item, tracked, game_dir)
            return {"kind": "item", "item": decorated, "tracked": decorated["tracked"]}
        if kind == "collection":
            for item in resolved["items"]:
                self._details_cache[item["id"]] = item
            collection = {
                **resolved,
                "items": [self._decorate_pack_item(item, tracked, game_dir) for item in resolved["items"]],
            }
            return {"kind": "collection", "collection": collection}
        for item in resolved["items"]:
            self._details_cache[item["id"]] = item
        return {
            "kind": "batch",
            "items": [self._decorate_pack_item(item, tracked, game_dir) for item in resolved["items"]],
        }

    # ---- settings ----

    @api_method
    def save_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        before = self.store.get_settings()
        patch = dict(patch or {})
        if "tuning" in patch and isinstance(patch["tuning"], dict):
            patch["tuning"] = normalize_tuning(patch["tuning"])
        if "game_dir" in patch and isinstance(patch["game_dir"], str):
            candidate = patch["game_dir"].strip()
            if candidate and not Path(candidate).is_dir():
                raise ValueError(f"Game folder does not exist: {candidate}")
            patch["game_dir"] = candidate
        if "storage_dir" in patch and isinstance(patch["storage_dir"], str):
            candidate = patch["storage_dir"].strip()
            if candidate:
                try:
                    Path(candidate).mkdir(parents=True, exist_ok=True)
                except OSError as exc:
                    raise ValueError(f"Could not use that tools folder: {exc}") from exc
            patch["storage_dir"] = candidate
        updated = self.store.update_settings(patch)
        bridge_keys_changed = any(
            key in patch and before.get(key) != updated.get(key) for key in ("bridge_enabled", "bridge_port")
        )
        if bridge_keys_changed:
            self._start_bridge()
        return {"settings": updated, "bridge": self.get_bridge_info()}

    # ---- workshop jobs ----

    def _run_workshop_download(
        self,
        job: Job,
        item_id: str,
        game_dir: Path,
        steamcmd: Path,
        details: dict[str, Any] | None = None,
        source: str = "downloader",
    ) -> dict[str, Any]:
        previous = self.store.get_tracked().get(item_id) or {}
        if details is None:
            try:
                details = self._lookup_item(item_id)
            except Exception as exc:  # noqa: BLE001
                job.log(f"Could not fetch Steam details (continuing): {exc}")
        if details:
            job.log(f"Workshop item: {details.get('title') or item_id} ({item_id})")
        source_dir = download_workshop_item(steamcmd, item_id, job.log)
        target_relative = previous.get("relative_path")
        disabled = bool(previous.get("disabled", False))
        result = import_item_dir(
            source_dir,
            item_id,
            game_dir,
            overwrite=bool(previous),
            target_relative=target_relative,
            disabled=disabled,
            keep_backup=bool(previous),
        )
        clear_steamcmd_cache_item(steamcmd, item_id)
        old_time = previous.get("time_updated") or 0
        new_time = (details or {}).get("time_updated") or old_time or 0
        entry = {
            "id": item_id,
            "title": (details or {}).get("title") or previous.get("title") or f"Workshop item {item_id}",
            "kind": result["kind"],
            "relative_path": result["relative_path"],
            "target": result["target"],
            "size_bytes": result["size_bytes"],
            "file_count": result["file_count"],
            "time_updated": new_time,
            "file_size": (details or {}).get("file_size") or result["size_bytes"],
            "installed_at": utc_now(),
            "source": source,
            "update_available": False,
            "disabled": bool(result.get("disabled", False)),
            "rollback_available": bool(result.get("backup_available", False)),
        }
        if result.get("backup_available"):
            entry["rollback_time_updated"] = old_time or new_time
        elif previous.get("rollback_time_updated"):
            entry["rollback_time_updated"] = previous.get("rollback_time_updated")
        self.store.set_tracked(item_id, entry)
        location = result["relative_path"] + (" (disabled)" if result.get("disabled") else "")
        job.log(f"Installed to {location} ({result['kind']})")
        return entry

    def _submit_workshop_download(
        self, item_id: str, source: str = "downloader", title: str | None = None
    ) -> str:
        parsed = workshop.parse_item_id(item_id)
        if not parsed:
            raise ValueError("Invalid workshop item ID")

        def run(job: Job) -> dict[str, Any]:
            game_dir = self._require_game_dir()
            details = None
            try:
                details = self._lookup_item(parsed)
                job.title = f"Download {details['title']}"
                job.meta["title"] = details["title"]
                job.meta["preview_url"] = details.get("preview_url")
            except Exception as exc:  # noqa: BLE001
                job.log(f"Could not fetch Steam details (continuing): {exc}")
            job.set_progress(None, "Preparing SteamCMD")
            settings = self.store.get_settings()
            steamcmd = ensure_steamcmd(self.store.tools_dir, settings.get("steamcmd_dir", ""), job.log)
            job.set_progress(None, "Downloading from Steam")
            entry = self._run_workshop_download(
                job, parsed, game_dir, steamcmd, details=details, source=source
            )
            return {"item": entry}

        return self.jobs.submit(
            "workshop_download",
            title or f"Download Workshop item {parsed}",
            run,
            meta={"item_id": parsed, "source": source},
        )

    def _submit_workshop_download_batch(
        self, ids: list[str], source: str = "batch", skip_existing: bool = True
    ) -> str:
        clean: list[str] = []
        for raw in ids or []:
            parsed = workshop.parse_item_id(str(raw))
            if parsed and parsed not in clean:
                clean.append(parsed)
        if not clean:
            raise ValueError("No workshop items to download")

        def run(job: Job) -> dict[str, Any]:
            game_dir = self._require_game_dir()
            tracked = self.store.get_tracked()
            skipped: list[dict[str, Any]] = []
            todo: list[str] = []
            for item_id in clean:
                entry = tracked.get(item_id)
                if (
                    skip_existing
                    and entry
                    and local_item_exists(
                        game_dir, entry.get("relative_path"), bool(entry.get("disabled", False))
                    )
                ):
                    skipped.append({"item_id": item_id, "title": entry.get("title") or item_id})
                    job.log(f"Already installed, skipping {item_id} ({entry.get('title') or item_id})")
                    continue
                todo.append(item_id)
            if not todo:
                job.log("Every item in this batch is already installed.")
                return {"downloaded": [], "skipped": skipped, "failed": []}
            details: dict[str, Any] = {}
            try:
                details = self._cached_details(todo)
            except Exception as exc:  # noqa: BLE001
                job.log(f"Could not fetch Steam details for the batch: {exc}")
            settings = self.store.get_settings()
            steamcmd = ensure_steamcmd(self.store.tools_dir, settings.get("steamcmd_dir", ""), job.log)
            downloaded: list[dict[str, Any]] = []
            failed: list[dict[str, str]] = []
            for index, item_id in enumerate(todo, start=1):
                info = details.get(item_id) or {}
                job.set_progress(
                    int((index - 1) * 100 / len(todo)),
                    f"Installing {index}/{len(todo)}: {info.get('title') or item_id}",
                )
                job.log(f"[{index}/{len(todo)}] {info.get('title') or item_id} ({item_id})")
                try:
                    entry = self._run_workshop_download(
                        job, item_id, game_dir, steamcmd, details=info or None, source=source
                    )
                    downloaded.append(entry)
                except Exception as exc:  # noqa: BLE001
                    failed.append({"item_id": item_id, "error": str(exc)})
                    job.log(f"FAILED {item_id}: {exc}")
            job.set_progress(100, f"Downloaded {len(downloaded)} item(s)")
            job.log(f"Batch done: {len(downloaded)} installed, {len(skipped)} skipped, {len(failed)} failed")
            return {"downloaded": downloaded, "skipped": skipped, "failed": failed}

        return self.jobs.submit(
            "workshop_download_batch",
            f"Install {len(clean)} workshop item(s)",
            run,
            meta={"ids": clean, "source": source},
        )

    def _submit_workshop_import(self, ids: list[str], move: bool = False) -> str:
        clean_ids = []
        for raw in ids or []:
            parsed = workshop.parse_item_id(str(raw))
            if parsed and parsed not in clean_ids:
                clean_ids.append(parsed)
        if not clean_ids:
            raise ValueError("Pick at least one workshop item to import")

        def run(job: Job) -> dict[str, Any]:
            game_dir = self._require_game_dir()
            workshop_dir = self._path_or_none(self._game().get("workshop_dir"))
            if workshop_dir is None or not workshop_dir.is_dir():
                raise RuntimeError("No workshop content folder was found")
            try:
                details = self._cached_details(clean_ids)
            except Exception as exc:  # noqa: BLE001
                job.log(f"Steam details unavailable, using local names: {exc}")
                details = {}
            imported: list[dict[str, Any]] = []
            failed: list[dict[str, str]] = []
            for index, item_id in enumerate(clean_ids, start=1):
                source_dir = workshop_dir / item_id
                info = details.get(item_id) or {}
                job.set_progress(
                    int((index - 1) * 100 / len(clean_ids)), f"Importing {info.get('title') or item_id}"
                )
                try:
                    if not source_dir.is_dir():
                        raise FileNotFoundError(f"Workshop folder for {item_id} is missing")
                    result = import_item_dir(source_dir, item_id, game_dir, overwrite=False, move=move)
                    entry = {
                        "id": item_id,
                        "title": info.get("title") or result["name"],
                        "kind": result["kind"],
                        "relative_path": result["relative_path"],
                        "target": result["target"],
                        "size_bytes": result["size_bytes"],
                        "file_count": result["file_count"],
                        "time_updated": info.get("time_updated") or 0,
                        "file_size": info.get("file_size") or result["size_bytes"],
                        "installed_at": utc_now(),
                        "source": "workshop_import",
                        "update_available": False,
                    }
                    self.store.set_tracked(item_id, entry)
                    imported.append(entry)
                    job.log(
                        f"Imported {item_id} as {result['kind']} '{result['name']}' -> {result['relative_path']}"
                        + (" (removed workshop copy)" if result["moved"] else "")
                    )
                except Exception as exc:  # noqa: BLE001
                    failed.append({"item_id": item_id, "error": str(exc)})
                    job.log(f"FAILED {item_id}: {exc}")
            job.log(f"Imported {len(imported)} item(s), {len(failed)} failed")
            return {"imported": imported, "failed": failed}

        return self.jobs.submit(
            "workshop_import",
            f"Import {len(clean_ids)} workshop item(s) into the local library",
            run,
            meta={"ids": clean_ids, "move": bool(move)},
        )

    def _submit_update_items(self, ids: list[str]) -> str:
        tracked = self.store.get_tracked()
        targets = [str(i) for i in (ids or tracked.keys()) if str(i) in tracked]
        if not targets:
            raise ValueError("No tracked local items to update")

        def run(job: Job) -> dict[str, Any]:
            game_dir = self._require_game_dir()
            settings = self.store.get_settings()
            details: dict[str, Any] = {}
            try:
                details = self._cached_details(targets)
            except Exception as exc:  # noqa: BLE001
                job.log(f"Could not fetch workshop metadata: {exc}")
            steamcmd = ensure_steamcmd(self.store.tools_dir, settings.get("steamcmd_dir", ""), job.log)
            updated: list[dict[str, Any]] = []
            failed: list[dict[str, str]] = []
            for index, item_id in enumerate(targets, start=1):
                previous = self.store.get_tracked().get(item_id) or {}
                info = details.get(item_id) or {}
                job.set_progress(
                    int((index - 1) * 100 / len(targets)),
                    f"Updating {info.get('title') or previous.get('title') or item_id}",
                )
                try:
                    job.log(f"Updating {item_id}: {info.get('title') or previous.get('title') or item_id}")
                    source_dir = download_workshop_item(steamcmd, item_id, job.log)
                    result = import_item_dir(
                        source_dir,
                        item_id,
                        game_dir,
                        overwrite=True,
                        target_relative=previous.get("relative_path"),
                        disabled=bool(previous.get("disabled", False)),
                        keep_backup=True,
                    )
                    clear_steamcmd_cache_item(steamcmd, item_id)
                    old_time = previous.get("time_updated") or 0
                    entry = {
                        **previous,
                        "title": info.get("title") or previous.get("title") or f"Workshop item {item_id}",
                        "kind": result["kind"],
                        "relative_path": result["relative_path"],
                        "target": result["target"],
                        "size_bytes": result["size_bytes"],
                        "file_count": result["file_count"],
                        "time_updated": info.get("time_updated") or previous.get("time_updated") or 0,
                        "file_size": info.get("file_size") or result["size_bytes"],
                        "installed_at": utc_now(),
                        "update_available": False,
                        "source": previous.get("source") or "update",
                        "disabled": bool(result.get("disabled", False)),
                        "rollback_available": bool(result.get("backup_available", False)),
                    }
                    if result.get("backup_available"):
                        entry["rollback_time_updated"] = old_time
                    self.store.set_tracked(item_id, entry)
                    updated.append(entry)
                except Exception as exc:  # noqa: BLE001
                    failed.append({"item_id": item_id, "error": str(exc)})
                    job.log(f"FAILED {item_id}: {exc}")
            job.log(f"Updated {len(updated)} item(s), {len(failed)} failed")
            return {"updated": updated, "failed": failed}

        return self.jobs.submit(
            "update_items",
            f"Update {len(targets)} local workshop item(s)",
            run,
            meta={"ids": targets},
        )

    def _submit_t7patch_install(self) -> str:
        def run(job: Job) -> dict[str, Any]:
            job.set_progress(None, "Checking the latest T7Patch release")
            release = patches.fetch_t7patch_latest()
            job.log(
                f"Latest T7Patch: {release['version']} ({release['tag']}), published {release.get('published_at')}"
            )
            job.set_progress(None, f"Downloading T7Patch {release['version']}")
            cfg = self.store.get_settings().get("t7patch") or {}
            info = patches.install_t7patch(self.store, cfg, release, job.log)
            summary = {
                **release,
                "notes": str(release.get("notes") or "")[:2000],
            }
            self.store.state["t7patch_latest"] = summary
            self.store.state["t7patch_checked_at"] = utc_now()
            self.store.save_state()
            return info

        return self.jobs.submit("t7patch_install", "Install the latest T7Patch", run)

    def _submit_t7x_install(self) -> str:
        def run(job: Job) -> dict[str, Any]:
            game_dir = self._require_game_dir()
            job.set_progress(None, "Downloading the T7X client")
            info = patches.install_t7x(self.store, game_dir, job.log)
            try:
                remote = patches.t7x_remote_info()
                self.store.state["t7x_remote"] = remote
                self.store.save_state()
            except RuntimeError:
                pass
            return info

        return self.jobs.submit("t7x_install", "Install the T7X client into the BO3 folder", run)

    @api_method
    def start_job(self, kind: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        payload = payload or {}
        if kind not in ALLOWED_JOB_KINDS:
            raise ValueError(f"Unknown job kind: {kind}")
        if kind == "workshop_download":
            job_id = self._submit_workshop_download(str(payload.get("item_id") or payload.get("query") or ""))
        elif kind == "workshop_download_batch":
            job_id = self._submit_workshop_download_batch(
                list(payload.get("ids") or []),
                source=str(payload.get("source") or "batch"),
                skip_existing=bool(payload.get("skip_existing", True)),
            )
        elif kind == "workshop_import":
            job_id = self._submit_workshop_import(
                list(payload.get("ids") or []), bool(payload.get("move", False))
            )
        elif kind == "update_items":
            job_id = self._submit_update_items(list(payload.get("ids") or []))
        elif kind == "t7patch_install":
            job_id = self._submit_t7patch_install()
        elif kind == "t7x_install":
            job_id = self._submit_t7x_install()
        else:  # pragma: no cover
            raise ValueError(f"Unknown job kind: {kind}")
        return {"job_id": job_id}

    @api_method
    def get_job(self) -> dict[str, Any]:
        return self.jobs.snapshot()

    @api_method
    def clear_job(self) -> dict[str, Any]:
        self.jobs.clear_finished()
        return self.jobs.snapshot()

    # ---- updates ----

    @api_method
    def check_updates(self) -> dict[str, Any]:
        tracked = self.store.get_tracked()
        if not tracked:
            return {"checked": 0, "updates": [], "unavailable": []}
        try:
            details = workshop.fetch_details(list(tracked.keys()))
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(str(exc)) from exc
        updates: list[dict[str, Any]] = []
        unavailable: list[str] = []
        with self.store._lock:  # noqa: SLF001 - same package
            now = utc_now()
            for item_id, entry in tracked.items():
                info = details.get(item_id)
                if not info:
                    continue
                if info.get("result") != 1:
                    entry["unavailable"] = True
                    unavailable.append(item_id)
                    continue
                entry["unavailable"] = False
                if info.get("title"):
                    if not entry.get("title") or str(entry.get("title")).startswith("Workshop item"):
                        entry["title"] = info["title"]
                remote_updated = int(info.get("time_updated") or 0)
                local_updated = int(entry.get("time_updated") or 0)
                entry["remote_time_updated"] = remote_updated
                entry["last_checked"] = now
                entry["update_available"] = bool(remote_updated and remote_updated > local_updated)
                if entry["update_available"]:
                    updates.append(
                        {
                            "item_id": item_id,
                            "title": entry.get("title") or info["title"],
                            "time_updated": remote_updated,
                            "installed_time_updated": local_updated,
                        }
                    )
            self.store.save_state()
        return {"checked": len(tracked), "updates": updates, "unavailable": unavailable}

    # ---- deletion ----

    @api_method
    def delete_local_item(self, relative_path: str, enabled: bool = True) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        base = game_dir if enabled else game_dir / DISABLED_DIRNAME
        target = base / str(relative_path)
        roots = [game_dir / "usermaps", game_dir / "mods"]
        if not enabled:
            roots = [game_dir / DISABLED_DIRNAME / "usermaps", game_dir / DISABLED_DIRNAME / "mods"]
        freed = safe_rmtree(target, roots)
        removed_tracked: list[str] = []
        key = str(relative_path).replace("\\", "/").strip("/").casefold()
        still_here = local_item_exists(game_dir, relative_path, True) or local_item_exists(
            game_dir, relative_path, False
        )
        if not still_here:
            delete_rollback(game_dir, relative_path)
            for item_id, entry in self.store.get_tracked().items():
                if str(entry.get("relative_path") or "").replace("\\", "/").strip("/").casefold() == key:
                    self.store.remove_tracked(item_id)
                    removed_tracked.append(item_id)
        self.store.add_activity(
            "library",
            f"Removed local item {relative_path}{'' if enabled else ' (disabled copy)'} ({freed / (1024 * 1024):.1f} MB freed)",
            "info",
        )
        return {"removed": str(relative_path), "freed_bytes": freed, "removed_tracked": removed_tracked}

    @api_method
    def toggle_library_item(self, relative_path: str, enable: bool) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        result = toggle_local_item(game_dir, relative_path, bool(enable))
        key = str(relative_path).replace("\\", "/").strip("/").casefold()
        for item_id, entry in self.store.get_tracked().items():
            if str(entry.get("relative_path") or "").replace("\\", "/").strip("/").casefold() == key:
                entry["disabled"] = not bool(enable)
                entry["target"] = result["path"]
                self.store.set_tracked(item_id, entry)
        self.store.add_activity(
            "library",
            f"{'Enabled' if enable else 'Disabled'} local item {relative_path}",
            "info",
        )
        return result

    @api_method
    def rollback_library_item(self, relative_path: str, enabled: bool = True) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        result = rollback_local_item(game_dir, relative_path, bool(enabled))
        key = str(relative_path).replace("\\", "/").strip("/").casefold()
        updated_entry: dict[str, Any] | None = None
        for item_id, entry in self.store.get_tracked().items():
            if str(entry.get("relative_path") or "").replace("\\", "/").strip("/").casefold() == key:
                current_time = entry.get("time_updated") or 0
                previous_time = entry.get("rollback_time_updated") or 0
                entry["time_updated"] = previous_time or current_time
                entry["rollback_time_updated"] = current_time
                entry["rollback_available"] = bool(result.get("rollback_available"))
                entry["update_available"] = True
                entry["target"] = result["path"]
                self.store.set_tracked(item_id, entry)
                updated_entry = entry
                break
        self.store.add_activity(
            "library",
            f"Rolled back local item {relative_path} to the previous saved version",
            "success",
        )
        return {**result, "tracked": updated_entry}

    @api_method
    def delete_workshop_items(self, ids: list[str]) -> dict[str, Any]:
        game = self._game()
        workshop_dir = self._path_or_none(game.get("workshop_dir"))
        if workshop_dir is None or not workshop_dir.is_dir():
            raise RuntimeError("No workshop content folder was found")
        deleted = []
        total = 0
        for raw in ids or []:
            item_id = str(raw).strip()
            if not item_id.isdigit():
                continue
            target = workshop_dir / item_id
            if not target.is_dir():
                continue
            freed = safe_rmtree(target, [workshop_dir])
            deleted.append({"item_id": item_id, "freed_bytes": freed})
            total += freed
        if deleted:
            self.store.add_activity(
                "workshop",
                f"Deleted {len(deleted)} workshop leftovers ({total / (1024 * 1024):.1f} MB freed)",
                "info",
            )
        return {"deleted": deleted, "freed_bytes": total, "count": len(deleted)}

    # ---- tuning ----

    @api_method
    def apply_tuning(self, tuning: dict[str, Any]) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        config_path = game_dir / "players" / "config.ini"
        result = apply_tuning_to_config(config_path, tuning, self.store.backups_dir)
        self.store.update_settings({"tuning": result["tuning"]})
        count = len(result["changed"])
        self.store.add_activity(
            "tuning",
            f"Applied BO3 tuning ({count} change{'s' if count != 1 else ''}); backup {Path(result['backup']).name if result['backup'] else 'none'}",
            "success",
        )
        return result

    @api_method
    def restore_config_backup(self) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        config_path = game_dir / "players" / "config.ini"
        result = restore_latest_backup(config_path, self.store.backups_dir)
        self.store.add_activity("tuning", f"Restored config.ini from {result['restored']}", "info")
        return result

    @api_method
    def set_d3dcompiler(self, renamed: bool) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        status = set_d3dcompiler_renamed(game_dir, bool(renamed))
        self.store.add_activity(
            "tuning",
            "Renamed d3dcompiler_46.dll to .nachtkit-bak" if renamed else "Restored d3dcompiler_46.dll",
            "info",
        )
        return status

    @api_method
    def set_fullscreen_optimizations(self, disabled: bool) -> dict[str, Any]:
        game_dir = self._require_game_dir()
        status = set_fullscreen_optimizations(game_dir, bool(disabled))
        self.store.add_activity(
            "tuning",
            "Disabled fullscreen optimisations for BO3"
            if disabled
            else "Re-enabled fullscreen optimisations for BO3",
            "info",
        )
        return status

    @api_method
    def set_game_bar_disabled(self, disabled: bool) -> dict[str, Any]:
        status = set_game_bar_disabled(bool(disabled))
        self.store.add_activity(
            "tuning",
            "Disabled Xbox Game Bar capture" if disabled else "Re-enabled Xbox Game Bar capture",
            "info",
        )
        return status

    # ---- T7Patch / T7X ----

    @api_method
    def check_t7patch_latest(self) -> dict[str, Any]:
        release = patches.fetch_t7patch_latest()
        summary = {**release, "notes": str(release.get("notes") or "")[:2000]}
        self.store.state["t7patch_latest"] = summary
        self.store.state["t7patch_checked_at"] = utc_now()
        self.store.save_state()
        info = patches.installed_t7patch(self.store)
        info["update_available"] = bool(
            info["installed"] and str(info.get("version") or "") != str(release.get("version") or "")
        )
        return {"latest": summary, "installed": info}

    @api_method
    def check_t7x_remote(self) -> dict[str, Any]:
        remote = patches.t7x_remote_info()
        self.store.state["t7x_remote"] = remote
        self.store.save_state()
        game_dir = self._path_or_none(self._game().get("game_dir"))
        info = patches.installed_t7x(self.store, game_dir)
        update = False
        if info["installed"]:
            if remote.get("etag") and info.get("etag"):
                update = remote["etag"] != info["etag"]
            elif remote.get("last_modified") and info.get("last_modified"):
                update = remote["last_modified"] != info["last_modified"]
        info["update_available"] = update
        return {"remote": remote, "installed": info}

    @api_method
    def save_t7patch_config(self, cfg: dict[str, Any]) -> dict[str, Any]:
        clean = patches.normalize_patch_config(cfg)
        self.store.update_settings({"t7patch": clean})
        info = patches.installed_t7patch(self.store)
        written = False
        if info["installed"]:
            patches.write_t7patch_config(Path(info["dir"]), clean)
            written = True
        self.store.add_activity(
            "t7patch",
            f"Saved T7Patch config (friends only {'on' if clean['isfriendsonly'] else 'off'}, auto-install mods "
            f"{'ON' if clean['autoinstallmods'] else 'off'}, password {'set' if clean['networkpassword'] else 'empty'})",
            "info" if not clean["autoinstallmods"] else "warn",
        )
        return {"config": clean, "written": written, "dir": info.get("dir")}

    # ---- launch ----

    @api_method
    def launch(self, mode: str | None = None, options: dict[str, Any] | None = None) -> dict[str, Any]:
        settings = self.store.get_settings()
        mode = (mode or settings.get("launch_mode") or "t7patch").lower()
        if mode not in ("t7patch", "t7x", "vanilla"):
            raise ValueError("Unknown launch mode")
        game = self._game()
        if not game.get("installed") or not game.get("game_dir"):
            raise RuntimeError(
                "Black Ops III is not installed or its folder was not found. Set it in Settings."
            )
        game_dir = Path(str(game["game_dir"]))
        if not (game_dir / "BlackOps3.exe").exists():
            raise RuntimeError("BlackOps3.exe was not found in the game folder")
        launch_opts = {**settings.get("launch", {}), **(options or {})}

        t7patch_info = patches.installed_t7patch(self.store)
        t7patch_exe = Path(t7patch_info["exe_path"]) if t7patch_info.get("exe_path") else None
        patch_dir = Path(t7patch_info["dir"]) if t7patch_info.get("dir") else None
        if mode == "t7patch":
            if not t7patch_info.get("installed") or t7patch_exe is None or patch_dir is None:
                raise RuntimeError("T7Patch is not installed yet. Install it from the Protect page first.")
            cfg = patches.get_t7patch_config_for_launch(self.store, t7patch_info)
            patches.write_t7patch_config(patch_dir, cfg)
            self.store.update_settings({"t7patch": cfg, "launch_mode": mode})
        elif mode == "t7x":
            self.store.update_settings({"launch_mode": mode})
        else:
            self.store.update_settings({"launch_mode": mode})

        steps: list[str] = []

        def log(line: str) -> None:
            steps.append(line)

        result = launcher.launch_game(
            mode,
            game_dir,
            t7patch_exe,
            game_dir / "t7x.exe",
            patch_dir,
            launch_opts,
            log=log,
        )
        label = {
            "t7patch": "Black Ops III with T7Patch",
            "t7x": "T7X client",
            "vanilla": "vanilla Black Ops III",
        }[mode]
        killed = result.get("killed") or []
        suffix = f"; closed {len(killed)} overlay(s)" if killed else ""
        self.store.add_activity("launch", f"Launched {label}{suffix}", "success")
        return result

    # ---- friends, setup, support and optional features ----

    def _current_patch_config(self) -> dict[str, Any]:
        settings = self.store.get_settings()
        info = patches.installed_t7patch(self.store)
        if info["installed"]:
            return patches.get_t7patch_config_for_launch(self.store, info)
        folder = self._path_or_none(settings.get("t7patch_dir"))
        on_disk = patches.read_t7patch_config(folder)
        return patches.normalize_patch_config({**settings.get("t7patch", {}), **(on_disk or {})})

    @api_method
    def create_friend_pack(self, options: dict[str, Any] | None = None) -> dict[str, Any]:
        options = options or {}
        settings = self.store.get_settings()
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        tracked = self.store.get_tracked()
        requested = options.get("item_ids")
        wanted = {str(x) for x in requested} if isinstance(requested, list) else None
        items: list[dict[str, Any]] = []
        for item_id, entry in tracked.items():
            if wanted is not None and str(item_id) not in wanted:
                continue
            if not game_dir or not local_item_exists(
                game_dir, entry.get("relative_path"), bool(entry.get("disabled", False))
            ):
                continue
            items.append(
                {
                    "id": str(item_id),
                    "title": entry.get("title") or f"Workshop item {item_id}",
                    "kind": entry.get("kind") or "unknown",
                }
            )
        config_path = self._path_or_none(game.get("config_path"))
        config_exists = bool(config_path and config_path.exists())
        tuning = (
            read_tuning(config_path, settings.get("tuning"))
            if (config_path and config_exists)
            else normalize_tuning(settings.get("tuning"))
        )
        tuning.pop("_config_exists", None)
        pack = packs.build_pack(
            host=str(self.system.get("hostname") or "NachtKit host"),
            items=items,
            patch_config=self._current_patch_config(),
            tuning=tuning,
            launch=settings.get("launch"),
            launch_mode=settings.get("launch_mode"),
            include_password=bool(options.get("include_password", True)),
            include_tuning=bool(options.get("include_tuning", True)),
        )
        code = packs.encode_pack(pack)
        return {
            "code": code,
            "pack": pack,
            "invite_text": packs.invite_text(pack, code),
            "item_count": len(pack["items"]),
        }

    @api_method
    def preview_friend_pack(self, code: str) -> dict[str, Any]:
        pack = packs.decode_pack(code)
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        tracked = self.store.get_tracked()
        ids = [item["id"] for item in pack.get("items", [])]
        details: dict[str, dict[str, Any]] = {}
        if ids:
            try:
                details = self._cached_details(ids)
            except Exception:  # noqa: BLE001 - offline preview still works
                details = {}
        items: list[dict[str, Any]] = []
        missing: list[str] = []
        for item in pack.get("items", []):
            info = details.get(item["id"]) or {}
            entry = tracked.get(item["id"])
            installed = bool(
                entry
                and game_dir
                and local_item_exists(
                    game_dir, entry.get("relative_path"), bool(entry.get("disabled", False))
                )
            )
            items.append(
                {
                    **item,
                    "title": info.get("title") or item.get("title") or f"Workshop item {item['id']}",
                    "installed": installed,
                    "size_bytes": info.get("file_size") or 0,
                }
            )
            if not installed:
                missing.append(item["id"])
        return {
            "pack": pack,
            "items": items,
            "missing_ids": missing,
            "installed_count": len(items) - len(missing),
            "missing_count": len(missing),
        }

    @api_method
    def apply_friend_pack(self, code: str, download_missing: bool = True) -> dict[str, Any]:
        pack = packs.decode_pack(code)
        settings = self.store.get_settings()
        steps: list[str] = []
        warnings: list[str] = []

        clean = dict(self._current_patch_config())
        patch = pack.get("t7patch")
        if patch is not None:
            if patch.get("networkpassword"):
                clean["networkpassword"] = patch["networkpassword"]
                steps.append("Set the network password from the pack")
            else:
                warnings.append(
                    "The pack did not include a network password; your existing password was kept."
                )
            clean["isfriendsonly"] = True
            clean["autoinstallmods"] = False
        else:
            clean["isfriendsonly"] = True
            clean["autoinstallmods"] = False
            warnings.append(
                "The pack did not include T7Patch settings; Friends only is on and auto-install mods is off."
            )
        self.store.update_settings({"t7patch": clean})
        patch_info = patches.installed_t7patch(self.store)
        if patch_info["installed"] and patch_info.get("dir"):
            patches.write_t7patch_config(Path(str(patch_info["dir"])), clean)
            steps.append("Wrote T7Patch settings.json and t7patch.conf")

        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        if pack.get("tuning"):
            config_path = self._path_or_none(game.get("config_path"))
            if config_path and config_path.exists():
                result = apply_tuning_to_config(config_path, pack["tuning"], self.store.backups_dir)
                self.store.update_settings({"tuning": result["tuning"]})
                steps.append(f"Applied tuning ({len(result['changed'])} config change(s))")
            else:
                self.store.update_settings({"tuning": normalize_tuning(pack["tuning"])})
                warnings.append("players/config.ini was not found, so tuning was saved but not written yet.")
        if pack.get("launch"):
            self.store.update_settings({"launch": {**settings.get("launch", {}), **pack["launch"]}})
            steps.append("Applied launch options (CPU affinity and overlay closing)")
        if pack.get("launch_mode"):
            self.store.update_settings({"launch_mode": pack["launch_mode"]})
            steps.append(f"Launch mode set to {pack['launch_mode']}")

        tracked = self.store.get_tracked()
        missing: list[str] = []
        for item in pack.get("items", []):
            entry = tracked.get(item["id"])
            installed = bool(
                entry
                and game_dir
                and local_item_exists(
                    game_dir, entry.get("relative_path"), bool(entry.get("disabled", False))
                )
            )
            if not installed:
                missing.append(item["id"])
        job_id = None
        if download_missing and missing:
            if not game_dir:
                warnings.append("Install Black Ops III before the missing items can be downloaded.")
            else:
                job_id = self._submit_workshop_download_batch(
                    missing, source="friend_pack", skip_existing=True
                )
                steps.append(f"Queued {len(missing)} missing workshop item(s) for download")
        self.store.add_activity(
            "friend_pack",
            f"Applied friend pack from {pack.get('host')} ({len(missing)} item(s) missing)",
            "success",
        )
        return {
            "pack": pack,
            "steps": steps,
            "warnings": warnings,
            "missing_ids": missing,
            "job_id": job_id,
        }

    @api_method
    def choose_folder(self, title: str = "", initial: str = "") -> dict[str, Any]:
        if self._window is None:
            raise RuntimeError("Folder picker is only available in the desktop window")
        import webview

        directory = initial if initial and Path(initial).is_dir() else str(Path.home())
        try:
            dialog_type = webview.FileDialog.FOLDER
        except AttributeError:  # pragma: no cover - older pywebview
            dialog_type = webview.FOLDER_DIALOG
        result = self._window.create_file_dialog(dialog_type, directory=directory)
        if not result:
            return {"path": None}
        if isinstance(result, (list, tuple)):
            return {"path": str(result[0])}
        return {"path": str(result)}

    @api_method
    def save_external_file(self, suggested_name: str, content: str) -> dict[str, Any]:
        if self._window is None:
            raise RuntimeError("Save dialog is only available in the desktop window")
        if not isinstance(content, str) or len(content.encode("utf-8")) > 2_000_000:
            raise ValueError("File content is too large to save")
        name = re.sub(r'[<>:"/\\|?*]+', "-", str(suggested_name or "nachtkit.txt")).strip() or "nachtkit.txt"
        import webview

        try:
            dialog_type = webview.FileDialog.SAVE
        except AttributeError:  # pragma: no cover - older pywebview
            dialog_type = webview.SAVE_DIALOG
        result = self._window.create_file_dialog(dialog_type, save_filename=name)
        if not result:
            return {"saved": False, "path": None}
        path = Path(result if isinstance(result, str) else result[0])
        path.write_text(content, encoding="utf-8")
        return {"saved": True, "path": str(path)}

    @api_method
    def get_diagnostics(self) -> dict[str, Any]:
        data = self.get_local_state()["data"]
        return {"text": diagnostics.build_diagnostics(data)}

    @api_method
    def save_diagnostics(self) -> dict[str, Any]:
        data = self.get_local_state()["data"]
        text = diagnostics.build_diagnostics(data)
        folder = self.store.storage_root / "diagnostics"
        folder.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
        path = folder / f"nachtkit-diagnostics-{stamp}.txt"
        path.write_text(text, encoding="utf-8")
        return {"path": str(path), "text": text}

    @api_method
    def repair_setup(self) -> dict[str, Any]:
        steps: list[str] = []
        warnings: list[str] = []
        settings = self.store.get_settings()
        game = self._game()
        game_dir = self._path_or_none(game.get("game_dir")) if game.get("installed") else None
        if game_dir and game_dir.is_dir():
            config_path = game_dir / "players" / "config.ini"
            if config_path.exists():
                try:
                    result = apply_tuning_to_config(
                        config_path, settings.get("tuning", {}), self.store.backups_dir
                    )
                    steps.append(f"Re-applied tuning ({len(result['changed'])} change(s))")
                except Exception as exc:  # noqa: BLE001
                    warnings.append(f"Tuning repair failed: {exc}")
            else:
                warnings.append("config.ini does not exist yet, so tuning was skipped.")
            d3d = d3dcompiler_status(game_dir)
            if d3d["state"] == "present":
                set_d3dcompiler_renamed(game_dir, True)
                steps.append("Renamed d3dcompiler_46.dll again")
            elif d3d["state"] == "renamed":
                steps.append("d3dcompiler_46.dll is already renamed")
            else:
                warnings.append("d3dcompiler_46.dll was not found to rename")
            set_fullscreen_optimizations(game_dir, True)
            steps.append("Ensured fullscreen optimisations are disabled")
        else:
            warnings.append("Black Ops III was not found, so tuning and game-folder fixes were skipped.")
        t7_info = patches.installed_t7patch(self.store)
        if t7_info["installed"] and t7_info.get("dir"):
            patches.write_t7patch_config(Path(str(t7_info["dir"])), self._current_patch_config())
            steps.append("Rewrote T7Patch settings.json and t7patch.conf")
        else:
            warnings.append("T7Patch is not installed, so its config was not rewritten")
        if settings.get("bridge_enabled", True):
            self._start_bridge()
            if self.bridge:
                steps.append(f"Restarted the workshop bridge on port {self.bridge.port}")
            else:
                warnings.append("The workshop bridge could not start")
        self.store.add_activity(
            "repair", "Repaired setup: " + "; ".join(steps or ["nothing needed"]), "success"
        )
        return {"steps": steps, "warnings": warnings}

    @api_method
    def check_app_update(self) -> dict[str, Any]:
        settings = self.store.get_settings()
        repo = str(settings.get("update_repo") or "").strip()
        if repo:
            info = updates.check_for_update(repo)
            self.store.state["app_update"] = info
            self.store.save_state()
            return info
        url = str(settings.get("update_manifest_url") or "").strip()
        if not url:
            return {
                "configured": False,
                "current_version": APP_VERSION,
                "update_available": False,
                "message": "No GitHub repository is configured yet.",
            }
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https":
            raise ValueError("Update manifest URL must start with https://")
        request = urllib.request.Request(url, headers={"User-Agent": f"NachtKit/{APP_VERSION}"})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read().decode("utf-8", errors="replace"))
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"Could not check for NachtKit updates: {exc}") from exc
        if not isinstance(data, dict):
            raise RuntimeError("Update manifest is not valid JSON")
        latest = str(data.get("version") or "").strip()
        info = {
            "configured": True,
            "source": "manifest",
            "current_version": APP_VERSION,
            "latest_version": latest or APP_VERSION,
            "update_available": bool(
                latest and updates.version_key(latest) > updates.version_key(APP_VERSION)
            ),
            "url": str(data.get("url") or ""),
            "notes": str(data.get("notes") or "")[:1000],
            "checked_at": utc_now(),
        }
        self.store.state["app_update"] = info
        self.store.save_state()
        return info

    @api_method
    def prepare_app_update(self) -> dict[str, Any]:
        settings = self.store.get_settings()
        repo = str(settings.get("update_repo") or "").strip()
        if not repo:
            raise RuntimeError("Set a GitHub repository in Settings first (owner/repo).")
        result = updates.prepare_update(repo, self.store.storage_root)
        self._prepared_update = result
        self.store.add_activity(
            "update",
            f"Downloaded NachtKit {result['version']} update and unpacked it",
            "info",
        )
        return result

    @api_method
    def apply_app_update(self) -> dict[str, Any]:
        if not getattr(sys, "frozen", False):
            raise RuntimeError(
                "Self-update works in the packaged NachtKit.exe only. In a source run, pull the repository or download the release."
            )
        prepared = self._prepared_update
        if not prepared:
            raise RuntimeError("Download an update first with Check now, then press Update now again.")
        source = Path(str(prepared["source_dir"])).resolve()
        app_dir = Path(sys.executable).resolve().parent
        if not (source / "NachtKit.exe").exists():
            raise RuntimeError("The downloaded update is incomplete; download it again.")
        if source == app_dir:
            raise RuntimeError("The update is already in place.")
        script = updates.write_updater_script(source, app_dir, str(prepared["version"]))
        updates.launch_updater(script)
        self.store.add_activity(
            "update",
            f"Installing NachtKit {prepared['version']} and restarting",
            "info",
        )
        window = self._window

        def close_now() -> None:
            try:
                if window is not None:
                    window.destroy()
            except Exception:  # noqa: BLE001
                pass

        threading.Timer(0.9, close_now).start()
        return {
            "applying": True,
            "version": prepared["version"],
            "message": "NachtKit will close, replace its files and restart.",
        }

    @api_method
    def set_shortcuts(self, desktop: bool, start_menu: bool) -> dict[str, Any]:
        result = shortcuts.set_shortcuts(bool(desktop), bool(start_menu))
        labels = []
        if desktop:
            labels.append("Desktop")
        if start_menu:
            labels.append("Start Menu")
        self.store.add_activity("shortcuts", f"Shortcuts updated ({', '.join(labels) or 'removed'})", "info")
        return result

    @api_method
    def enable_portable_mode(self) -> dict[str, Any]:
        marker = app_base_dir() / PORTABLE_MARKER
        target = app_base_dir() / "NachtKit-data"
        if portable_mode() and self.store.root.resolve() == target.resolve():
            return {
                "already": True,
                "marker": str(marker),
                "data_dir": str(target),
                "message": "Already running in portable mode.",
            }
        target.mkdir(parents=True, exist_ok=True)
        old_root = self.store.root
        for filename in ("settings.json", "state.json"):
            src = old_root / filename
            dst = target / filename
            if src.exists() and not dst.exists():
                shutil.copy2(src, dst)
        for sub in ("tools", "backups", "userscript"):
            src = old_root / sub
            dst = target / sub
            if src.exists() and not dst.exists():
                try:
                    shutil.copytree(src, dst)
                except OSError:
                    pass
        old_tools = old_root / "tools"
        new_tools = target / "tools"

        def rewrite(value: Any) -> Any:
            if isinstance(value, str) and value.lower().startswith(str(old_tools).lower()):
                return str(new_tools) + value[len(str(old_tools)) :]
            return value

        settings_path = target / "settings.json"
        if settings_path.exists():
            try:
                settings_data = json.loads(settings_path.read_text(encoding="utf-8"))
                if isinstance(settings_data, dict):
                    if isinstance(settings_data.get("t7patch_dir"), str):
                        settings_data["t7patch_dir"] = rewrite(settings_data["t7patch_dir"])
                    if isinstance(settings_data.get("steamcmd_dir"), str):
                        settings_data["steamcmd_dir"] = rewrite(settings_data["steamcmd_dir"])
                    if isinstance(settings_data.get("storage_dir"), str):
                        settings_data["storage_dir"] = rewrite(settings_data["storage_dir"])
                    settings_path.write_text(json.dumps(settings_data, indent=2), encoding="utf-8")
            except (OSError, ValueError):
                pass
        state_path = target / "state.json"
        if state_path.exists():
            try:
                state_data = json.loads(state_path.read_text(encoding="utf-8"))
                if isinstance(state_data, dict):
                    t7state = state_data.get("t7patch")
                    if isinstance(t7state, dict):
                        t7state["dir"] = rewrite(t7state.get("dir"))
                        t7state["exe_path"] = rewrite(t7state.get("exe_path"))
                    state_path.write_text(json.dumps(state_data, indent=2), encoding="utf-8")
            except (OSError, ValueError):
                pass
        marker.write_text(
            "NachtKit portable data lives in NachtKit-data next to this file.\r\n", encoding="utf-8"
        )
        return {
            "already": False,
            "marker": str(marker),
            "data_dir": str(target),
            "message": "Portable mode enabled. Restart NachtKit; settings and tools now live in NachtKit-data next to the app.",
        }

    @api_method
    def open_steam_install(self) -> dict[str, Any]:
        os.startfile("steam://install/311210")  # type: ignore[attr-defined]
        return {"opened": "steam://install/311210"}

    @api_method
    def open_workshop_browser(self, url: str = "") -> dict[str, Any]:
        settings = self.store.get_settings()
        if not settings.get("workshop_browser_enabled", False):
            raise RuntimeError(
                "The built-in Workshop browser is turned off. Enable it in Settings or run the setup wizard."
            )
        import webview

        target = workshop_browser.browser_url(url)

        def on_loaded(window: Any) -> None:
            try:
                window.evaluate_js(workshop_browser.INJECT_JS)
            except Exception:  # noqa: BLE001 - injection can fail on error pages
                pass

        child = webview.create_window(
            "NachtKit Workshop",
            target,
            js_api=WorkshopWindowApi(self),
            width=1220,
            height=840,
            min_size=(920, 640),
            background_color="#0b0e13",
        )
        try:
            child.events.loaded += on_loaded
        except Exception:  # noqa: BLE001
            pass
        self._workshop_window = child
        return {"opened": True, "url": target}

    # ---- opening things ----

    def _allowed_roots(self) -> list[Path]:
        roots = [self.store.root]
        game = self._game()
        for key in ("game_dir", "workshop_dir", "steam_root"):
            path = self._path_or_none(game.get(key))
            if path:
                roots.append(path)
        return roots

    @api_method
    def open_path(self, path: str) -> dict[str, Any]:
        target = Path(str(path)).resolve()
        allowed = False
        for root in self._allowed_roots():
            try:
                target.relative_to(root.resolve())
                allowed = True
                break
            except (ValueError, OSError):
                continue
        if not allowed:
            raise ValueError("Refusing to open a path outside the game, Steam or NachtKit folders")
        if not target.exists():
            raise FileNotFoundError(f"Path does not exist: {target}")
        os.startfile(str(target))  # type: ignore[attr-defined]
        return {"opened": str(target)}

    @api_method
    def open_url(self, url: str) -> dict[str, Any]:
        parsed = urllib.parse.urlparse(str(url))
        if parsed.scheme != "https" or parsed.hostname not in ALLOWED_URL_HOSTS:
            raise ValueError("Only known documentation and Steam/GitHub links can be opened")
        webbrowser.open(str(url))
        return {"opened": str(url)}

    @api_method
    def open_userscript_install(self) -> dict[str, Any]:
        if self.bridge is None or not self.bridge.port:
            raise RuntimeError("The Workshop bridge is not running. Enable it in Settings first.")
        url = f"http://127.0.0.1:{self.bridge.port}/nachtkit-workshop.user.js"
        webbrowser.open(url)
        return {"url": url}

    @api_method
    def save_userscript(self) -> dict[str, Any]:
        port = (
            self.bridge.port
            if self.bridge and self.bridge.port
            else int(self.store.get_settings().get("bridge_port", 53115))
        )
        folder = self.store.root / "userscript"
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / "nachtkit-workshop.user.js"
        path.write_text(userscript_for_port(port), encoding="utf-8")
        return {"path": str(path), "port": port}

    @api_method
    def get_userscript(self) -> dict[str, Any]:
        return {
            "script": userscript_for_port(self.bridge.port if self.bridge and self.bridge.port else 53115)
        }


def main() -> None:
    import webview

    if getattr(sys, "frozen", False):
        project_root = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    else:
        project_root = Path(__file__).resolve().parent.parent
    dist_index = project_root / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        raise SystemExit("Frontend is not built. Run `pnpm build` in frontend/ first.")

    store = Store()
    api = Api(store=store)
    if getattr(sys, "frozen", False):
        try:
            shortcuts.refresh_existing()
        except Exception:  # noqa: BLE001 - shortcuts are optional
            pass
    api._start_bridge()  # noqa: SLF001
    window = webview.create_window(
        "NachtKit",
        url=dist_index.as_uri(),
        js_api=api,
        width=1380,
        height=900,
        min_size=(1080, 720),
        background_color="#07090c",
        text_select=False,
    )
    api.attach_window(window)
    try:
        webview.start(debug=bool(os.environ.get("NACHTKIT_DEBUG")), private_mode=False)
    finally:
        if api.bridge is not None:
            api.bridge.stop()
