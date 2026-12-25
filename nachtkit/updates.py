"""GitHub release update checks and self-update for the packaged Windows app."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

from .state import APP_VERSION, utc_now

DEFAULT_REPO = "Bristopher/NachtKit"
RELEASE_API = "https://api.github.com/repos/{repo}/releases/latest"
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
USER_AGENT = f"NachtKit/{APP_VERSION}"


def version_key(text: str) -> tuple[int, ...]:
    numbers = [int(part) for part in re.findall(r"\d+", str(text or ""))]
    return tuple((numbers + [0, 0, 0, 0, 0, 0])[:6])


def normalize_tag_version(tag: str) -> str:
    return re.sub(r"^[vV.]+", "", str(tag or "").strip())


def fetch_latest_release(repo: str) -> dict[str, Any]:
    repo = str(repo or "").strip()
    if not REPO_RE.match(repo):
        raise ValueError("GitHub repository must look like owner/repo, for example Bristopher/NachtKit")
    request = urllib.request.Request(
        RELEASE_API.format(repo=repo),
        headers={"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            data = json.loads(response.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise RuntimeError(f"No release found for github.com/{repo} yet") from exc
        raise RuntimeError(f"GitHub release check failed ({exc.code}) for {repo}") from exc
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise RuntimeError(f"Could not check GitHub releases for {repo}: {exc}") from exc
    if not isinstance(data, dict):
        raise RuntimeError("GitHub returned an unexpected release response")
    tag = str(data.get("tag_name") or data.get("name") or "").strip()
    version = normalize_tag_version(tag) or str(data.get("name") or "").strip()
    assets: list[dict[str, Any]] = []
    for raw in data.get("assets") or []:
        if not isinstance(raw, dict):
            continue
        assets.append(
            {
                "name": str(raw.get("name") or ""),
                "size": int(raw.get("size") or 0),
                "download_url": str(raw.get("browser_download_url") or ""),
                "digest": str(raw.get("digest") or ""),
            }
        )
    return {
        "tag": tag,
        "version": version,
        "name": str(data.get("name") or tag or version),
        "html_url": str(data.get("html_url") or f"https://github.com/{repo}/releases/latest"),
        "published_at": data.get("published_at"),
        "notes": str(data.get("body") or ""),
        "assets": assets,
        "repo": repo,
    }


def pick_windows_asset(release: dict[str, Any]) -> dict[str, Any] | None:
    candidates = []
    for asset in release.get("assets") or []:
        name = str(asset.get("name") or "").lower()
        if not name.endswith(".zip"):
            continue
        if "source" in name or "linux" in name or "mac" in name:
            continue
        if "win" in name or "nachtkit" in name:
            candidates.append(asset)
    if not candidates:
        return None
    candidates.sort(
        key=lambda a: (0 if "win64" in str(a.get("name", "")).lower() else 1, -int(a.get("size") or 0))
    )
    return candidates[0]


def check_for_update(repo: str) -> dict[str, Any]:
    release = fetch_latest_release(repo)
    latest = str(release.get("version") or "")
    asset = pick_windows_asset(release)
    return {
        "configured": True,
        "source": "github",
        "repo": repo,
        "current_version": APP_VERSION,
        "latest_version": latest or APP_VERSION,
        "update_available": bool(latest and version_key(latest) > version_key(APP_VERSION)),
        "url": release.get("html_url"),
        "notes": str(release.get("notes") or "")[:1500],
        "published_at": release.get("published_at"),
        "release_name": release.get("name"),
        "asset_name": asset.get("name") if asset else None,
        "asset_size": asset.get("size") if asset else 0,
        "checked_at": utc_now(),
    }


def _download_asset(url: str, dest: Path, log=lambda *_: None) -> str:
    dest.parent.mkdir(parents=True, exist_ok=True)
    log(f"Downloading {url}")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    digest = hashlib.sha256()
    total = 0
    with urllib.request.urlopen(request, timeout=180) as response, open(dest, "wb") as handle:
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            handle.write(chunk)
            digest.update(chunk)
            total += len(chunk)
    log(f"Downloaded {total / (1024 * 1024):.1f} MB")
    return f"sha256:{digest.hexdigest()}"


def _extract_zip_safely(zip_path: Path, dest: Path) -> None:
    dest_resolved = dest.resolve()
    with zipfile.ZipFile(zip_path) as archive:
        for member in archive.infolist():
            target = (dest / member.filename).resolve()
            try:
                target.relative_to(dest_resolved)
            except ValueError as exc:
                raise RuntimeError("The update zip contains an unsafe path") from exc
        archive.extractall(dest)


def prepare_update(repo: str, storage_root: Path, log=lambda *_: None) -> dict[str, Any]:
    """Download the latest Windows release zip and unpack it for the updater script."""
    if not getattr(sys, "frozen", False):
        raise RuntimeError(
            "Self-update works in the packaged NachtKit.exe. In a source run, pull the repository or download the release zip from GitHub."
        )
    release = fetch_latest_release(repo)
    latest = str(release.get("version") or "")
    if not latest or version_key(latest) <= version_key(APP_VERSION):
        raise RuntimeError(f"You are already on the latest version ({APP_VERSION})")
    asset = pick_windows_asset(release)
    if asset is None or not asset.get("download_url"):
        raise RuntimeError(
            f"Release {release.get('tag')} has no Windows zip asset; open the release page instead"
        )
    update_root = storage_root / "updates" / re.sub(r"[^A-Za-z0-9_.-]+", "_", latest)
    if update_root.exists():
        for child in update_root.iterdir():
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                child.unlink(missing_ok=True)
    update_root.mkdir(parents=True, exist_ok=True)
    zip_path = update_root / (asset["name"] or "NachtKit-update.zip")
    log(f"Fetching NachtKit {latest} from github.com/{repo}")
    actual_digest = _download_asset(str(asset["download_url"]), zip_path, log)
    expected = str(asset.get("digest") or "").strip().lower()
    if expected and expected.startswith("sha256:") and expected != actual_digest:
        raise RuntimeError("Downloaded update failed its SHA-256 check")
    if asset.get("size") and zip_path.stat().st_size != int(asset["size"]):
        log("Warning: downloaded size differs from GitHub's asset size")
    extracted = update_root / "extracted"
    extracted.mkdir(parents=True, exist_ok=True)
    _extract_zip_safely(zip_path, extracted)
    exes = list(extracted.rglob("NachtKit.exe"))
    if not exes:
        raise RuntimeError("The update zip did not contain NachtKit.exe")
    source_dir = exes[0].parent
    return {
        "ready": True,
        "version": latest,
        "source_dir": str(source_dir),
        "zip_path": str(zip_path),
        "release_url": release.get("html_url"),
        "notes": str(release.get("notes") or "")[:1500],
        "asset_name": asset["name"],
    }


def write_updater_script(source_dir: Path, app_dir: Path, version: str) -> Path:
    """Write the batch file that waits for NachtKit to exit, copies the update and restarts it."""
    safe_version = re.sub(r"[^A-Za-z0-9_.-]+", "_", version)
    script_path = Path(tempfile.gettempdir()) / f"nachtkit-update-{safe_version}.cmd"
    content = "\r\n".join(
        [
            "@echo off",
            "setlocal",
            "ping -n 2 127.0.0.1 >nul",
            ":wait",
            'tasklist /FI "IMAGENAME eq NachtKit.exe" 2>nul | find /I "NachtKit.exe" >nul',
            "if not errorlevel 1 (",
            "  ping -n 1 -w 500 127.0.0.1 >nul",
            "  goto wait",
            ")",
            f'robocopy "{source_dir}" "{app_dir}" /E /R:3 /W:1 /NFL /NDL /NJH /NJS /NP >nul',
            f'start "" "{app_dir / "NachtKit.exe"}"',
            "endlocal",
            "",
        ]
    )
    script_path.write_text(content, encoding="utf-8")
    return script_path


def launch_updater(script_path: Path) -> None:
    flags = 0
    if os.name == "nt":
        flags = (
            0x00000008 | 0x00000200 | 0x08000000
        )  # DETACHED_PROCESS | NEW_PROCESS_GROUP | CREATE_NO_WINDOW
    subprocess.Popen(["cmd.exe", "/c", str(script_path)], creationflags=flags, close_fds=True)
