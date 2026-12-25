from __future__ import annotations

import json
import os
import re
import shutil
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

MAP_FF_RE = re.compile(r"^(?:en_)?((?:zm|mp|cp)_[A-Za-z0-9_]+)\.ff$", re.IGNORECASE)
MAP_XPAK_RE = re.compile(r"^(?:en_)?((?:zm|mp|cp)_[A-Za-z0-9_]+)\.xpak$", re.IGNORECASE)
INVALID_FOLDER_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
DISABLED_DIRNAME = ".nachtkit-disabled"
ROLLBACK_DIRNAME = ".nachtkit-rollback"


def _canonical_item_rel(relative_path: str) -> Path:
    rel = Path(str(relative_path).replace("\\", "/"))
    if len(rel.parts) != 2 or rel.parts[0] not in ("usermaps", "mods") or ".." in rel.parts:
        raise ValueError("Path is not a valid usermaps/ or mods/ folder")
    return rel


def _item_base(game_dir: Path, disabled: bool) -> Path:
    return game_dir / DISABLED_DIRNAME if disabled else game_dir


def local_item_exists(game_dir: Path, relative_path: str | None, disabled: bool = False) -> bool:
    if not relative_path:
        return False
    try:
        rel = _canonical_item_rel(relative_path)
    except ValueError:
        return False
    return (_item_base(game_dir, disabled) / rel).is_dir()


def sanitize_folder_name(name: str, fallback: str = "item") -> str:
    cleaned = INVALID_FOLDER_RE.sub("", str(name or "")).strip().rstrip(". ")
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        cleaned = fallback
    return cleaned[:80]


def compute_dir_stats(path: Path) -> tuple[int, int, float]:
    """(bytes, file_count, latest_mtime_epoch)."""
    total = 0
    count = 0
    latest = 0.0
    for root, _dirs, files in os.walk(path):
        for filename in files:
            try:
                stat = os.stat(os.path.join(root, filename))
            except OSError:
                continue
            total += stat.st_size
            count += 1
            if stat.st_mtime > latest:
                latest = stat.st_mtime
    return total, count, latest


def _iso(ts: float) -> str | None:
    if not ts:
        return None
    return datetime.fromtimestamp(ts, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _depth(path: Path, root: Path) -> int:
    try:
        return len(path.relative_to(root).parts)
    except ValueError:
        return 999


def _read_mod_name(mod_json: Path, fallback: str) -> str:
    try:
        data = json.loads(mod_json.read_text(encoding="utf-8", errors="replace"))
    except (OSError, ValueError):
        return fallback
    if isinstance(data, dict):
        for key in ("name", "title", "Name", "Title"):
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return fallback


def _find_zone_map(zone_dir: Path) -> str | None:
    try:
        entries = sorted(zone_dir.iterdir(), key=lambda p: p.name.lower())
    except OSError:
        return None
    for entry in entries:
        if entry.is_file():
            match = MAP_FF_RE.match(entry.name)
            if match:
                return match.group(1)
    return None


def _read_workshop_meta(item_dir: Path) -> tuple[Path, dict[str, Any]] | None:
    """Find and parse workshop.json (Type and FolderName) at the item root or one level down."""
    candidates = [item_dir / "workshop.json"]
    candidates.extend(sorted(p for p in item_dir.glob("*/workshop.json") if p.is_file()))
    for candidate in candidates:
        if not candidate.is_file():
            continue
        try:
            data = json.loads(candidate.read_text(encoding="utf-8-sig", errors="replace"))
        except (OSError, ValueError):
            continue
        if isinstance(data, dict):
            return candidate, data
    return None


def plan_workshop_item(item_dir: Path) -> dict[str, Any]:
    """Work out whether a workshop item is a mod or a custom map and where it should be copied."""
    if not item_dir.is_dir():
        raise ValueError("Workshop item folder does not exist")
    meta_found = _read_workshop_meta(item_dir)
    if meta_found is not None:
        meta_path, meta = meta_found
        source_root = meta_path.parent
        meta_type = str(meta.get("Type") or "").strip().lower()
        title = str(meta.get("Title") or "").strip()
        folder_meta = str(meta.get("FolderName") or "").strip()
        if meta_type == "mod":
            folder = sanitize_folder_name(folder_meta or title or item_dir.name)
            return {
                "kind": "mod",
                "name": title or folder_meta or folder,
                "folder": folder,
                "relative_path": f"mods/{folder}",
                "source_root": source_root,
                "wrap_zone": False,
            }
        if meta_type in ("map", "usermap"):
            zone_dirs = sorted(
                (p for p in source_root.rglob("zone") if p.is_dir() and _depth(p, source_root) <= 3),
                key=lambda p: (_depth(p, source_root), str(p).lower()),
            )
            has_zone = False
            detected_mapname = None
            for zone in zone_dirs:
                detected_mapname = _find_zone_map(zone)
                if detected_mapname:
                    has_zone = True
                    break
            if not has_zone:
                detected_mapname = None
                for candidate in sorted(source_root.rglob("*.ff")):
                    match = MAP_FF_RE.match(candidate.name)
                    if match:
                        detected_mapname = match.group(1)
                        break
            mapname = detected_mapname or folder_meta or title or item_dir.name
            folder = sanitize_folder_name(folder_meta or mapname or item_dir.name)
            name = title or detected_mapname or folder_meta or mapname
            return {
                "kind": "map",
                "name": name,
                "folder": folder,
                "relative_path": f"usermaps/{folder}",
                "source_root": source_root,
                "wrap_zone": not has_zone,
            }
    mod_jsons = sorted(
        (p for p in item_dir.rglob("mod.json") if p.is_file() and _depth(p, item_dir) <= 4),
        key=lambda p: _depth(p, item_dir),
    )
    if mod_jsons:
        mod_json = mod_jsons[0]
        source_root = mod_json.parent
        display_name = _read_mod_name(
            mod_json, source_root.name if source_root != item_dir else item_dir.name
        )
        folder = sanitize_folder_name(display_name if source_root != item_dir else source_root.name)
        if source_root == item_dir:
            folder = sanitize_folder_name(display_name)
        return {
            "kind": "mod",
            "name": display_name,
            "folder": folder,
            "relative_path": f"mods/{folder}",
            "source_root": source_root,
            "wrap_zone": False,
        }

    zone_dirs = sorted(
        (p for p in item_dir.rglob("zone") if p.is_dir() and _depth(p, item_dir) <= 3),
        key=lambda p: (_depth(p, item_dir), str(p).lower()),
    )
    for zone in zone_dirs:
        mapname = _find_zone_map(zone)
        if mapname:
            folder = sanitize_folder_name(mapname)
            return {
                "kind": "map",
                "name": mapname,
                "folder": folder,
                "relative_path": f"usermaps/{folder}",
                "source_root": zone.parent,
                "wrap_zone": False,
            }

    for file_pattern, regex in (("*.ff", MAP_FF_RE), ("*.xpak", MAP_XPAK_RE)):
        candidates = sorted(
            (p for p in item_dir.rglob(file_pattern) if p.is_file() and _depth(p, item_dir) <= 4),
            key=lambda p: (_depth(p, item_dir), str(p).lower()),
        )
        for candidate in candidates:
            match = regex.match(candidate.name)
            if match:
                mapname = match.group(1)
                folder = sanitize_folder_name(mapname)
                return {
                    "kind": "map",
                    "name": mapname,
                    "folder": folder,
                    "relative_path": f"usermaps/{folder}",
                    "source_root": candidate.parent,
                    "wrap_zone": True,
                }

    raise ValueError(f"Could not recognize a BO3 mod or custom map in {item_dir.name}")


def _unique_target(target: Path) -> Path:
    if not target.exists():
        return target
    for number in range(2, 1000):
        candidate = target.with_name(f"{target.name} ({number})")
        if not candidate.exists():
            return candidate
    return target.with_name(f"{target.name} ({uuid.uuid4().hex[:6]})")


def import_item_dir(
    item_dir: Path,
    item_id: str,
    game_dir: Path,
    overwrite: bool = False,
    move: bool = False,
    target_relative: str | None = None,
    disabled: bool = False,
    keep_backup: bool = False,
) -> dict[str, Any]:
    """Copy a workshop item folder into BO3's local mods/ or usermaps/ folder.

    When overwriting with keep_backup the previous version is kept in
    .nachtkit-rollback/ so the library can roll back a broken update.
    """
    plan = plan_workshop_item(item_dir)
    rel = _canonical_item_rel(target_relative or plan["relative_path"])
    base = _item_base(game_dir, disabled)
    target = base / rel
    rollback = game_dir / ROLLBACK_DIRNAME / rel
    backup: Path | None = None
    if target.exists():
        if overwrite:
            if keep_backup:
                if rollback.exists():
                    shutil.rmtree(rollback)
                rollback.parent.mkdir(parents=True, exist_ok=True)
                target.rename(rollback)
                backup = rollback
            else:
                backup = target.with_name(f"{target.name}.nachtkit-old-{uuid.uuid4().hex[:6]}")
                target.rename(backup)
        else:
            target = _unique_target(target)
    try:
        if plan["wrap_zone"]:
            dest = target / "zone"
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copytree(plan["source_root"], dest, dirs_exist_ok=True)
        else:
            target.mkdir(parents=True, exist_ok=True)
            shutil.copytree(plan["source_root"], target, dirs_exist_ok=True)
    except Exception:
        if backup is not None and backup.exists():
            if target.exists():
                shutil.rmtree(target, ignore_errors=True)
            backup.rename(target)
        raise
    moved = False
    if move:
        try:
            shutil.rmtree(item_dir)
            moved = True
        except OSError:
            moved = False
    if backup is not None and not keep_backup and backup.exists():
        shutil.rmtree(backup, ignore_errors=True)
    size_bytes, file_count, _latest = compute_dir_stats(target)
    relative = target.relative_to(base).as_posix()
    return {
        "item_id": str(item_id),
        "kind": plan["kind"],
        "name": plan["name"],
        "folder": target.name,
        "relative_path": relative,
        "target": str(target),
        "size_bytes": size_bytes,
        "file_count": file_count,
        "moved": moved,
        "disabled": bool(disabled),
        "overwritten": bool(overwrite and backup is not None),
        "backup_available": bool(keep_backup and backup is not None),
    }


def _rel_key(relative_path: str) -> str:
    return relative_path.replace("\\", "/").strip("/").casefold()


def scan_local_library(game_dir: Path, tracked: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    """Read usermaps/ and mods/ (plus disabled and rollback info) with tracked metadata attached."""
    tracked = tracked or {}
    by_rel: dict[str, dict[str, Any]] = {}
    for item_id, entry in tracked.items():
        rel = entry.get("relative_path")
        if rel:
            by_rel[_rel_key(rel)] = {**entry, "item_id": str(item_id)}

    def scan(base_root: Path, kind: str, enabled: bool) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        folder_name = "usermaps" if kind == "map" else "mods"
        folder = base_root / folder_name
        if not folder.is_dir():
            return items
        try:
            dirs = sorted((p for p in folder.iterdir() if p.is_dir()), key=lambda p: p.name.lower())
        except OSError:
            return items
        for directory in dirs:
            size_bytes, file_count, latest = compute_dir_stats(directory)
            display_name = directory.name
            if kind == "mod":
                mod_json = directory / "mod.json"
                if mod_json.exists():
                    display_name = _read_mod_name(mod_json, directory.name)
            relative = f"{folder_name}/{directory.name}"
            tracked_entry = by_rel.get(_rel_key(relative))
            rollback_exists = (game_dir / ROLLBACK_DIRNAME / relative).is_dir()
            items.append(
                {
                    "kind": kind,
                    "folder": directory.name,
                    "name": directory.name,
                    "title": (tracked_entry or {}).get("title") or display_name,
                    "relative_path": relative,
                    "path": str(directory),
                    "enabled": enabled,
                    "size_bytes": size_bytes,
                    "file_count": file_count,
                    "modified": _iso(latest),
                    "tracked": tracked_entry,
                    "item_id": (tracked_entry or {}).get("item_id"),
                    "update_available": bool((tracked_entry or {}).get("update_available", False)),
                    "rollback_available": bool(tracked_entry and rollback_exists),
                }
            )
        return items

    active_maps = scan(game_dir, "map", True)
    active_mods = scan(game_dir, "mod", True)
    disabled_root = game_dir / DISABLED_DIRNAME
    disabled_maps = scan(disabled_root, "map", False) if disabled_root.is_dir() else []
    disabled_mods = scan(disabled_root, "mod", False) if disabled_root.is_dir() else []
    maps = active_maps + disabled_maps
    mods = active_mods + disabled_mods
    return {
        "maps": maps,
        "mods": mods,
        "total_items": len(maps) + len(mods),
        "total_bytes": sum(i["size_bytes"] for i in maps + mods),
    }


def toggle_local_item(game_dir: Path, relative_path: str, enable: bool) -> dict[str, Any]:
    """Move an item between the active folder and .nachtkit-disabled without deleting it."""
    rel = _canonical_item_rel(relative_path)
    active = game_dir / rel
    disabled = game_dir / DISABLED_DIRNAME / rel
    if enable:
        if not disabled.is_dir():
            raise FileNotFoundError("That disabled item was not found")
        if active.exists():
            raise RuntimeError("An enabled copy of this item already exists")
        active.parent.mkdir(parents=True, exist_ok=True)
        disabled.rename(active)
        return {"relative_path": rel.as_posix(), "enabled": True, "path": str(active)}
    if not active.is_dir():
        raise FileNotFoundError("That enabled item was not found")
    if disabled.exists():
        raise RuntimeError("A disabled copy of this item already exists")
    disabled.parent.mkdir(parents=True, exist_ok=True)
    active.rename(disabled)
    return {"relative_path": rel.as_posix(), "enabled": False, "path": str(disabled)}


def rollback_local_item(game_dir: Path, relative_path: str, enabled: bool = True) -> dict[str, Any]:
    """Swap the active (or disabled) item with the saved previous version."""
    rel = _canonical_item_rel(relative_path)
    base = _item_base(game_dir, not enabled)
    target = base / rel
    rollback = game_dir / ROLLBACK_DIRNAME / rel
    if not rollback.is_dir():
        raise FileNotFoundError("No previous version is saved for this item")
    swap = target.with_name(f"{target.name}.nachtkit-swap-{uuid.uuid4().hex[:6]}")
    had_target = target.exists()
    if had_target:
        target.rename(swap)
    try:
        rollback.rename(target)
    except Exception:
        if had_target and swap.exists() and not target.exists():
            swap.rename(target)
        raise
    if had_target:
        rollback.parent.mkdir(parents=True, exist_ok=True)
        swap.rename(rollback)
        return {
            "relative_path": rel.as_posix(),
            "enabled": bool(enabled),
            "path": str(target),
            "rollback_available": True,
        }
    return {
        "relative_path": rel.as_posix(),
        "enabled": bool(enabled),
        "path": str(target),
        "rollback_available": False,
    }


def delete_rollback(game_dir: Path, relative_path: str) -> int:
    try:
        rel = _canonical_item_rel(relative_path)
    except ValueError:
        return 0
    rollback = game_dir / ROLLBACK_DIRNAME / rel
    if not rollback.exists():
        return 0
    size_bytes = compute_dir_stats(rollback)[0]
    shutil.rmtree(rollback, ignore_errors=True)
    return size_bytes


def find_workshop_items(workshop_dir: Path | None) -> list[dict[str, Any]]:
    """Every downloaded item folder under workshop/content/311210, with guessed kind and size."""
    if workshop_dir is None or not workshop_dir.is_dir():
        return []
    items: list[dict[str, Any]] = []
    try:
        entries = sorted(
            (p for p in workshop_dir.iterdir() if p.is_dir() and p.name.isdigit()), key=lambda p: p.name
        )
    except OSError:
        return []
    for entry in entries:
        size_bytes, file_count, latest = compute_dir_stats(entry)
        try:
            plan = plan_workshop_item(entry)
            kind = plan["kind"]
            name = plan["name"]
            relative_path = plan["relative_path"]
            error = None
        except ValueError as exc:
            kind = "unknown"
            name = f"Workshop item {entry.name}"
            relative_path = None
            error = str(exc)
        items.append(
            {
                "item_id": entry.name,
                "path": str(entry),
                "size_bytes": size_bytes,
                "file_count": file_count,
                "modified": _iso(latest),
                "kind": kind,
                "name": name,
                "relative_path": relative_path,
                "error": error,
            }
        )
    items.sort(key=lambda i: (-int(i["size_bytes"]), i["item_id"]))
    return items


def safe_rmtree(path: Path, allowed_roots: list[Path]) -> int:
    """Delete a directory only if it is a strict descendant of one of the allowed roots."""
    resolved = path.resolve()
    allowed = False
    for root in allowed_roots:
        try:
            root_resolved = root.resolve()
        except OSError:
            continue
        if resolved == root_resolved:
            raise ValueError("Refusing to delete a root folder")
        try:
            resolved.relative_to(root_resolved)
            allowed = True
            break
        except ValueError:
            continue
    if not allowed:
        raise ValueError("Refusing to delete a path outside the BO3 folders")
    if not resolved.exists():
        return 0
    size_bytes, _count, _latest = compute_dir_stats(resolved)
    shutil.rmtree(resolved)
    return size_bytes
