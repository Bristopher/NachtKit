from __future__ import annotations

import json
import re
import shutil
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .state import Store

T7PATCH_REPO = "Scroptss/T7Patch"
T7PATCH_LATEST_URL = f"https://api.github.com/repos/{T7PATCH_REPO}/releases/latest"
T7PATCH_EXE = "t7dwidm_protect.exe"
T7X_URL = "https://master.bo3.eu/t7x/t7x.exe"
USER_AGENT = "NachtKit/0.1"

_LOG = Callable[[str], None]


def _noop(_line: str) -> None:
    pass


def _strip_version(tag: str) -> str:
    return re.sub(r"^[vV.]+", "", str(tag or "").strip())


def _safe_tag(tag: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", str(tag or "patch").strip()) or "patch"


def _download(url: str, dest: Path, log: _LOG = _noop, label: str = "file") -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    log(f"Downloading {label} from {url}")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    total = 0
    with urllib.request.urlopen(request, timeout=180) as response, open(dest, "wb") as handle:
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            handle.write(chunk)
            total += len(chunk)
    log(f"Downloaded {label}: {total / (1024 * 1024):.2f} MB")
    return total


# ---- T7Patch (maintained Scroptss fork) ----


def fetch_t7patch_latest() -> dict[str, Any]:
    request = urllib.request.Request(
        T7PATCH_LATEST_URL,
        headers={"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            data = json.loads(response.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise RuntimeError(f"Could not check GitHub for the latest T7Patch: {exc}") from exc
    tag = str(data.get("tag_name") or data.get("name") or "")
    assets = data.get("assets") or []
    windows_asset = None
    for asset in assets:
        name = str(asset.get("name") or "")
        lower = name.lower()
        if lower.endswith(".zip") and "windows" in lower and "linux" not in lower:
            windows_asset = asset
            break
    if windows_asset is None:
        for asset in assets:
            name = str(asset.get("name") or "")
            if name.lower().endswith(".zip") and "linux" not in name.lower():
                windows_asset = asset
                break
    if windows_asset is None:
        raise RuntimeError("The latest T7Patch release has no Windows zip asset")
    return {
        "tag": tag,
        "version": _strip_version(tag),
        "name": str(data.get("name") or tag),
        "published_at": data.get("published_at"),
        "html_url": data.get("html_url") or f"https://github.com/{T7PATCH_REPO}/releases/latest",
        "notes": str(data.get("body") or ""),
        "asset_name": str(windows_asset.get("name") or ""),
        "asset_size": int(windows_asset.get("size") or 0),
        "download_url": str(windows_asset.get("browser_download_url") or ""),
    }


def normalize_patch_config(cfg: dict[str, Any] | None) -> dict[str, Any]:
    cfg = cfg or {}
    password = str(cfg.get("networkpassword") or "")
    return {
        "playername": str(cfg.get("playername") or "")[:15],
        "isfriendsonly": bool(cfg.get("isfriendsonly", True)),
        "autoinstallmods": bool(cfg.get("autoinstallmods", False)),
        "networkpassword": password[:1023],
    }


def read_t7patch_config(folder: Path | None) -> dict[str, Any] | None:
    if folder is None:
        return None
    path = folder / "settings.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8", errors="replace"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    return normalize_patch_config(data)


def write_t7patch_config(folder: Path, cfg: dict[str, Any]) -> dict[str, Any]:
    clean = normalize_patch_config(cfg)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "settings.json").write_text(json.dumps(clean, indent=2), encoding="utf-8")
    conf_lines = [
        f"playername={clean['playername']}",
        f"isfriendsonly={1 if clean['isfriendsonly'] else 0}",
        f"autoinstallmods={1 if clean['autoinstallmods'] else 0}",
        f"networkpassword={clean['networkpassword']}",
    ]
    (folder / "t7patch.conf").write_text("\n".join(conf_lines) + "\n", encoding="utf-8")
    return clean


def install_t7patch(
    store: Store,
    cfg: dict[str, Any],
    release: dict[str, Any] | None = None,
    log: _LOG = _noop,
) -> dict[str, Any]:
    release = release or fetch_t7patch_latest()
    tag = str(release["tag"])
    tool_root = store.tools_dir / "t7patch"
    tool_root.mkdir(parents=True, exist_ok=True)
    zip_path = tool_root / f"download-{_safe_tag(tag)}.zip"
    target_dir = tool_root / _safe_tag(tag)
    log(f"Installing T7Patch {release['version']} from {release['asset_name']}")
    _download(str(release["download_url"]), zip_path, log, label="T7Patch")
    target_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as archive:
        archive.extractall(target_dir)
    zip_path.unlink(missing_ok=True)
    exes = list(target_dir.rglob(T7PATCH_EXE))
    if not exes:
        raise RuntimeError("T7Patch was extracted but t7dwidm_protect.exe was not found")
    exe = exes[0]
    folder = exe.parent
    write_t7patch_config(folder, cfg)
    info = {
        "tag": tag,
        "version": str(release.get("version") or _strip_version(tag)),
        "dir": str(folder),
        "exe_path": str(exe),
        "published_at": release.get("published_at"),
        "html_url": release.get("html_url"),
    }
    store.state["t7patch"] = info
    store.state["t7patch_checked_at"] = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    store.save_state()
    store.update_settings({"t7patch_dir": str(folder)})
    log(f"T7Patch {info['version']} installed to {folder}")
    return info


def find_t7patch_exe(folder: str | None) -> Path | None:
    if not folder:
        return None
    base = Path(folder)
    direct = base / T7PATCH_EXE
    if direct.exists():
        return direct
    if not base.is_dir():
        return None
    matches = list(base.rglob(T7PATCH_EXE))
    return matches[0] if matches else None


def installed_t7patch(store: Store) -> dict[str, Any]:
    settings = store.get_settings()
    state_info = store.state.get("t7patch") or {}
    candidates: list[Path] = []
    exe = find_t7patch_exe(settings.get("t7patch_dir"))
    if exe is not None:
        candidates.append(exe)
    state_exe = find_t7patch_exe(state_info.get("dir"))
    if state_exe is not None and state_exe not in candidates:
        candidates.append(state_exe)
    tools_root = store.tools_dir / "t7patch"
    if tools_root.is_dir():
        for match in sorted(tools_root.rglob(T7PATCH_EXE), reverse=True):
            if match not in candidates:
                candidates.append(match)
    if not candidates:
        return {"installed": False, "dir": None, "exe_path": None, "version": None, "tag": None}
    exe = candidates[0]
    folder = exe.parent
    version = None
    tag = None
    for candidate_info in (state_info,):
        if candidate_info.get("dir") and Path(str(candidate_info["dir"])).resolve() == folder.resolve():
            version = candidate_info.get("version")
            tag = candidate_info.get("tag")
    if version is None:
        for child in (folder, folder.parent):
            tag = tag or child.name
        version = _strip_version(tag or "") or None
    return {
        "installed": True,
        "dir": str(folder),
        "exe_path": str(exe),
        "version": version,
        "tag": tag,
    }


def get_t7patch_config_for_launch(store: Store, info: dict[str, Any]) -> dict[str, Any]:
    folder = Path(info["dir"]) if info.get("dir") else None
    on_disk = read_t7patch_config(folder)
    base = store.get_settings().get("t7patch") or {}
    return normalize_patch_config({**base, **(on_disk or {})})


# ---- T7X (Alterware client) ----


def t7x_remote_info() -> dict[str, Any]:
    request = urllib.request.Request(T7X_URL, method="HEAD", headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            return {
                "url": T7X_URL,
                "size": int(response.headers.get("Content-Length") or 0),
                "last_modified": response.headers.get("Last-Modified") or "",
                "etag": response.headers.get("ETag") or "",
            }
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RuntimeError(f"Could not reach the T7X download server: {exc}") from exc


def installed_t7x(store: Store, game_dir: Path | None) -> dict[str, Any]:
    state_info = store.state.get("t7x") or {}
    exe = game_dir / "t7x.exe" if game_dir else None
    installed = bool(exe and exe.exists())
    return {
        "installed": installed,
        "exe_path": str(exe) if installed and exe else None,
        "downloaded_at": state_info.get("installed_at"),
        "last_modified": state_info.get("last_modified"),
        "etag": state_info.get("etag"),
        "source_url": T7X_URL,
    }


def install_t7x(store: Store, game_dir: Path, log: _LOG = _noop) -> dict[str, Any]:
    if not game_dir.is_dir():
        raise RuntimeError("Install Black Ops III first: the game folder was not found")
    cache = store.tools_dir / "t7x" / "t7x.exe"
    tmp = cache.with_suffix(".exe.tmp")
    _download(T7X_URL, tmp, log, label="T7X client")
    head = tmp.read_bytes()[:2]
    if head != b"MZ" or tmp.stat().st_size < 200_000:
        tmp.unlink(missing_ok=True)
        raise RuntimeError("The downloaded T7X file does not look like a Windows executable")
    cache.parent.mkdir(parents=True, exist_ok=True)
    if cache.exists():
        cache.unlink()
    tmp.rename(cache)
    destination = game_dir / "t7x.exe"
    if destination.exists():
        stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
        backup = game_dir / f"t7x.exe.bak-{stamp}"
        shutil.copy2(destination, backup)
        log(f"Backed up previous t7x.exe to {backup.name}")
    shutil.copy2(cache, destination)
    info = {
        "installed_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_url": T7X_URL,
        "size": destination.stat().st_size,
    }
    try:
        remote = t7x_remote_info()
        info["last_modified"] = remote.get("last_modified")
        info["etag"] = remote.get("etag")
    except RuntimeError:
        pass
    store.state["t7x"] = info
    store.save_state()
    log(f"T7X installed to {destination}")
    return installed_t7x(store, game_dir)
