from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
import urllib.request
import zipfile
from collections.abc import Callable
from pathlib import Path

STEAMCMD_URL = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip"
BO3_APP_ID = "311210"
_LOG = Callable[[str], None]


def _noop(_line: str) -> None:
    pass


def _download(url: str, dest: Path, log: _LOG) -> None:
    log(f"Downloading {url}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "NachtKit/0.1"})
    with urllib.request.urlopen(request, timeout=120) as response, open(dest, "wb") as handle:
        total = 0
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            handle.write(chunk)
            total += len(chunk)
    log(f"Downloaded {total / (1024 * 1024):.1f} MB")


def ensure_steamcmd(tools_dir: Path, override_dir: str = "", log: _LOG = _noop) -> Path:
    """Return a steamcmd.exe path, downloading Valve's SteamCMD on first use."""
    override = Path(override_dir) if override_dir else None
    if override and (override / "steamcmd.exe").exists():
        return override / "steamcmd.exe"
    base = override if override else tools_dir / "steamcmd"
    exe = base / "steamcmd.exe"
    if exe.exists():
        return exe
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="nachtkit-steamcmd-") as temp_dir:
        zip_path = Path(temp_dir) / "steamcmd.zip"
        _download(STEAMCMD_URL, zip_path, log)
        with zipfile.ZipFile(zip_path) as archive:
            archive.extractall(base)
    if not exe.exists():
        # Some archives wrap a single folder.
        matches = list(base.rglob("steamcmd.exe"))
        if not matches:
            raise RuntimeError("SteamCMD was downloaded but steamcmd.exe was not found")
        exe = matches[0]
    log(f"SteamCMD ready at {exe}")
    return exe


def _steamcmd_running() -> bool:
    """True if any steamcmd.exe process is alive (the bootstrap updater runs as a child)."""
    try:
        proc = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq steamcmd.exe", "/FO", "CSV", "/NH"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return "steamcmd.exe" in (proc.stdout or "").lower()


def _run_steamcmd(steamcmd_exe: Path, command: list[str], log: _LOG) -> int:
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.Popen(
        command,
        cwd=str(steamcmd_exe.parent),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=creationflags,
    )
    assert proc.stdout is not None
    for raw_line in proc.stdout:
        line = raw_line.rstrip()
        if line:
            log(line)
    return proc.wait()


def _item_ready(dest: Path) -> bool:
    return dest.is_dir() and any(dest.iterdir())


def _wait_for_steamcmd(dest: Path, log: _LOG, timeout: float = 240.0) -> bool:
    """After the first-run updater relaunches SteamCMD, wait for that child to finish."""
    deadline = time.monotonic() + timeout
    time.sleep(0.8)
    while time.monotonic() < deadline:
        if _item_ready(dest):
            return True
        if not _steamcmd_running():
            # Give the filesystem a moment, then check once more.
            time.sleep(0.6)
            return _item_ready(dest)
        time.sleep(0.5)
    return _item_ready(dest)


def download_workshop_item(steamcmd_exe: Path, item_id: str, log: _LOG = _noop) -> Path:
    """Run steamcmd anonymously and return the downloaded item folder.

    A freshly downloaded SteamCMD updates itself on first launch, prints
    "Update complete, launching..." and hands off to a child process, so the
    first invocation can return before the download starts. We wait for that
    child and retry once with the updated binary.
    """
    item_id = str(item_id)
    if not item_id.isdigit():
        raise ValueError("Workshop item ID must be numeric")
    workdir = steamcmd_exe.parent
    command = [
        str(steamcmd_exe),
        "+login",
        "anonymous",
        "+workshop_download_item",
        BO3_APP_ID,
        item_id,
        "+quit",
    ]
    dest = workdir / "steamapps" / "workshop" / "content" / BO3_APP_ID / item_id
    for attempt in (1, 2):
        log("Running SteamCMD workshop_download_item " + item_id + ("" if attempt == 1 else " (retry)"))
        code = _run_steamcmd(steamcmd_exe, command, log)
        if _item_ready(dest):
            log(f"SteamCMD finished item {item_id}")
            return dest
        if attempt == 1:
            log("SteamCMD may be updating itself on first run; waiting for it to finish...")
            if _wait_for_steamcmd(dest, log):
                log(f"SteamCMD finished item {item_id}")
                return dest
            log("SteamCMD is up to date now; running the download again...")
        else:
            reason = "SteamCMD exited without creating the item folder"
            if code != 0:
                reason = f"SteamCMD exited with code {code}"
            raise RuntimeError(f"SteamCMD did not download item {item_id}: {reason}")
    raise RuntimeError(f"SteamCMD did not download item {item_id}")


def clear_steamcmd_cache_item(steamcmd_exe: Path, item_id: str) -> None:
    """Remove SteamCMD's own copy after it has been imported into the local library."""
    item_dir = steamcmd_exe.parent / "steamapps" / "workshop" / "content" / BO3_APP_ID / str(item_id)
    if item_dir.is_dir():
        shutil.rmtree(item_dir, ignore_errors=True)
