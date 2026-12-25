from __future__ import annotations

import os
import subprocess
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .system_info import ALLOWED_KILL, OVERLAY_BY_LOWER, format_mask, parse_mask

_LOG = Callable[[str], None]
STEAM_RUN_URL = "steam://rungameid/311210"


def _noop(_line: str) -> None:
    pass


# ---- Win32 process helpers (ctypes, no extra dependency) ----


def find_pids(names: list[str]) -> dict[str, list[int]]:
    """Map lower-case exe name to running PIDs for the requested names."""
    wanted = {name.lower() for name in names}
    found: dict[str, list[int]] = {name.lower(): [] for name in names}
    if os.name != "nt":
        return found
    import ctypes
    import ctypes.wintypes as wt

    TH32CS_SNAPPROCESS = 0x00000002
    INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value

    class PROCESSENTRY32W(ctypes.Structure):
        _fields_ = [
            ("dwSize", wt.DWORD),
            ("cntUsage", wt.DWORD),
            ("th32ProcessID", wt.DWORD),
            ("th32DefaultHeapID", ctypes.c_void_p),
            ("th32ModuleID", wt.DWORD),
            ("cntThreads", wt.DWORD),
            ("th32ParentProcessID", wt.DWORD),
            ("pcPriClassBase", wt.LONG),
            ("dwFlags", wt.DWORD),
            ("szExeFile", wt.WCHAR * 260),
        ]

    kernel32 = ctypes.windll.kernel32
    snapshot = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snapshot == INVALID_HANDLE_VALUE or not snapshot:
        return found
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        if not kernel32.Process32FirstW(snapshot, ctypes.byref(entry)):
            return found
        while True:
            exe = str(entry.szExeFile).lower()
            if exe in wanted:
                found[exe].append(int(entry.th32ProcessID))
            if not kernel32.Process32NextW(snapshot, ctypes.byref(entry)):
                break
    finally:
        kernel32.CloseHandle(snapshot)
    return found


def set_process_affinity(pid: int, mask: int) -> bool:
    if os.name != "nt":
        return False
    import ctypes

    PROCESS_SET_INFORMATION = 0x0200
    PROCESS_QUERY_INFORMATION = 0x0400
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.OpenProcess(PROCESS_SET_INFORMATION | PROCESS_QUERY_INFORMATION, False, int(pid))
    if not handle:
        handle = kernel32.OpenProcess(PROCESS_SET_INFORMATION, False, int(pid))
    if not handle:
        return False
    try:
        return bool(kernel32.SetProcessAffinityMask(handle, ctypes.c_size_t(mask)))
    finally:
        kernel32.CloseHandle(handle)


def apply_affinity_when_ready(
    names: list[str], mask: int, log: _LOG = _noop, timeout: float = 120.0, poll: float = 0.4
) -> None:
    """Background thread target: pin each target process once it appears."""
    deadline = time.monotonic() + timeout
    applied: set[tuple[str, int]] = set()
    all_found_at: float | None = None
    while time.monotonic() < deadline:
        found = find_pids(names)
        for name, pids in found.items():
            for pid in pids:
                key = (name, pid)
                if key in applied:
                    continue
                if set_process_affinity(pid, mask):
                    applied.add(key)
                    log(f"Pinned {name} (PID {pid}) to CPU mask {format_mask(mask)}")
        if applied:
            if all_found_at is None:
                all_found_at = time.monotonic()
            if all(any(k[0] == n.lower() for k in applied) for n in names):
                return
            if all_found_at is not None and time.monotonic() - all_found_at > 20:
                return
        time.sleep(poll)


def start_affinity_watcher(
    names: list[str], mask: int, log: _LOG = _noop, timeout: float = 120.0
) -> threading.Thread:
    thread = threading.Thread(
        target=apply_affinity_when_ready,
        args=(names, mask, log, timeout),
        daemon=True,
        name="nachtkit-affinity",
    )
    thread.start()
    return thread


# ---- Overlay shutdown (allowlisted processes only) ----


def kill_overlay_processes(names: list[str], log: _LOG = _noop) -> list[str]:
    killed: list[str] = []
    seen: set[str] = set()
    for raw_name in names or []:
        lower = str(raw_name).strip().lower()
        if not lower or lower in seen:
            continue
        seen.add(lower)
        if lower not in ALLOWED_KILL:
            log(f"Skipped {raw_name}: not on the known overlay list")
            continue
        canonical = OVERLAY_BY_LOWER[lower]["process"]
        try:
            proc = subprocess.run(
                ["taskkill", "/IM", canonical, "/F"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=15,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except (OSError, subprocess.SubprocessError):
            continue
        if proc.returncode == 0:
            killed.append(canonical)
            log(f"Closed overlay process {canonical}")
    return killed


# ---- Launch orchestration ----


def launch_game(
    mode: str,
    game_dir: Path,
    t7patch_exe: Path | None,
    t7x_exe: Path | None,
    patch_dir: Path | None,
    options: dict[str, Any],
    log: _LOG = _noop,
) -> dict[str, Any]:
    if not game_dir.is_dir():
        raise RuntimeError("Black Ops III is not installed or the game folder is wrong")
    steps: list[str] = []
    killed: list[str] = []
    if options.get("kill_overlays", True):
        killed = kill_overlay_processes(list(options.get("kill_processes") or []), log)

    process_names: list[str]
    if mode == "t7patch":
        if t7patch_exe is None or not Path(t7patch_exe).exists():
            raise RuntimeError("T7Patch is not installed yet. Open Protect and install it first.")
        subprocess.Popen([str(t7patch_exe)], cwd=str(patch_dir or Path(t7patch_exe).parent))
        steps.append(f"Started T7Patch ({Path(t7patch_exe).name})")
        log(steps[-1])
        time.sleep(1.5)
        os.startfile(STEAM_RUN_URL)  # type: ignore[attr-defined]
        steps.append("Asked Steam to launch Black Ops III")
        log(steps[-1])
        process_names = ["BlackOps3.exe"]
    elif mode == "t7x":
        if t7x_exe is None or not Path(t7x_exe).exists():
            raise RuntimeError(
                "T7X is not installed in the game folder yet. Open Protect and install it first."
            )
        subprocess.Popen([str(t7x_exe)], cwd=str(game_dir))
        steps.append("Started T7X client")
        log(steps[-1])
        process_names = ["t7x.exe", "BlackOps3.exe"]
    elif mode == "vanilla":
        os.startfile(STEAM_RUN_URL)  # type: ignore[attr-defined]
        steps.append("Asked Steam to launch Black Ops III without a patch")
        log(steps[-1])
        process_names = ["BlackOps3.exe"]
    else:
        raise ValueError(f"Unknown launch mode: {mode}")

    affinity_started = False
    mask_hex = None
    if options.get("pin_affinity", True):
        mask = parse_mask(options.get("affinity_mask", "0xFF"))
        start_affinity_watcher(process_names, mask, log)
        affinity_started = True
        mask_hex = format_mask(mask)
        steps.append(f"Affinity watcher armed for {', '.join(process_names)} at {mask_hex}")
        log(steps[-1])
    return {
        "mode": mode,
        "steps": steps,
        "killed": killed,
        "affinity_started": affinity_started,
        "affinity_mask": mask_hex,
        "process_names": process_names,
    }


def running_status() -> dict[str, bool]:
    found = find_pids(["BlackOps3.exe", "t7x.exe", "t7dwidm_protect.exe"])
    return {
        "game_running": bool(found.get("blackops3.exe")),
        "t7x_running": bool(found.get("t7x.exe")),
        "t7patch_running": bool(found.get("t7dwidm_protect.exe")),
    }
