from __future__ import annotations

import csv
import io
import json
import os
import platform
import socket
import subprocess
from typing import Any

from .state import DEFAULT_TUNING

KNOWN_OVERLAYS: list[dict[str, str]] = [
    {"process": "Discord.exe", "name": "Discord", "hint": "Closes the Discord app and its in-game overlay"},
    {"process": "Overwolf.exe", "name": "Overwolf", "hint": "Known to crash BO3 while T7Patch loads"},
    {"process": "OverwolfBrowser.exe", "name": "Overwolf Browser", "hint": "Overwolf helper window"},
    {"process": "OverwolfHelper.exe", "name": "Overwolf Helper", "hint": "Overwolf helper process"},
    {"process": "OverwolfHelper64.exe", "name": "Overwolf Helper 64", "hint": "Overwolf helper process"},
    {"process": "obs64.exe", "name": "OBS Studio", "hint": "OBS hooks the game for capture and overlay"},
    {
        "process": "obs32.exe",
        "name": "OBS Studio 32-bit",
        "hint": "OBS hooks the game for capture and overlay",
    },
    {"process": "GameBar.exe", "name": "Xbox Game Bar", "hint": "Windows Game Bar overlay"},
    {"process": "GameBarFTServer.exe", "name": "Xbox Game Bar", "hint": "Windows Game Bar helper"},
    {
        "process": "NVIDIA Share.exe",
        "name": "NVIDIA Share overlay",
        "hint": "GeForce Experience / NVIDIA App overlay",
    },
    {"process": "NVIDIA Overlay.exe", "name": "NVIDIA Overlay", "hint": "NVIDIA App overlay"},
    {"process": "RTSS.exe", "name": "RTSS", "hint": "RivaTuner Statistics Server on-screen display"},
    {"process": "MSIAfterburner.exe", "name": "MSI Afterburner", "hint": "Hardware monitor overlay"},
]

OVERLAY_BY_LOWER = {item["process"].lower(): item for item in KNOWN_OVERLAYS}
ALLOWED_KILL = {item["process"].lower() for item in KNOWN_OVERLAYS}

_PS_SCRIPT = r"""
$ErrorActionPreference = 'SilentlyContinue'
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, CurrentRefreshRate, AdapterRAM)
$cs = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem
$bat = @(Get-CimInstance Win32_Battery)
$out = [pscustomobject]@{
  host = $env:COMPUTERNAME
  cpu = $cpu.Name
  cores = $cpu.NumberOfCores
  threads = $cpu.NumberOfLogicalProcessors
  ram_gb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
  model = (($cs.Manufacturer + ' ' + $cs.Model).Trim())
  os = ($os.Caption + ' ' + $os.BuildNumber)
  is_laptop = ($bat.Count -gt 0)
  gpus = @($gpus | ForEach-Object { @{ name = $_.Name; driver = $_.DriverVersion; refresh = $_.CurrentRefreshRate; vram = $_.AdapterRAM } })
} | ConvertTo-Json -Depth 5 -Compress
Write-Output $out
"""


def _fallback_system() -> dict[str, Any]:
    return {
        "hostname": socket.gethostname(),
        "cpu_name": platform.processor() or "Unknown CPU",
        "cores": os.cpu_count() or 0,
        "threads": os.cpu_count() or 0,
        "ram_gb": 0.0,
        "gpu_name": "Unknown GPU",
        "gpu_driver": "",
        "gpu_vram_bytes": 0,
        "refresh_hz": 0,
        "os": f"{platform.system()} {platform.release()}",
        "is_laptop": False,
        "model": "",
    }


def _pick_gpu(gpus: list[dict[str, Any]]) -> dict[str, Any] | None:
    if not gpus:
        return None
    preferred = [
        g
        for g in gpus
        if any(tag in str(g.get("name", "")) for tag in ("NVIDIA", "GeForce", "Radeon", "AMD"))
        and "Microsoft" not in str(g.get("name", ""))
    ]
    return (preferred or gpus)[0]


def detect_system() -> dict[str, Any]:
    """Best-effort machine details via CIM. Never raises; falls back to Python basics."""
    fallback = _fallback_system()
    if os.name != "nt":
        return fallback
    try:
        proc = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                _PS_SCRIPT,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=25,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return fallback
    text = (proc.stdout or "").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end < start:
        return fallback
    try:
        data = json.loads(text[start : end + 1])
    except ValueError:
        return fallback
    gpus = data.get("gpus") or []
    if isinstance(gpus, dict):
        gpus = [gpus]
    gpu = _pick_gpu(gpus) or {}
    refreshes = []
    for entry in gpus:
        try:
            value = int(entry.get("refresh") or 0)
        except (TypeError, ValueError):
            value = 0
        if value > 0:
            refreshes.append(value)
    threads = int(data.get("threads") or fallback["threads"])
    return {
        "hostname": str(data.get("host") or fallback["hostname"]),
        "cpu_name": str(data.get("cpu") or fallback["cpu_name"]).strip(),
        "cores": int(data.get("cores") or 0),
        "threads": threads,
        "ram_gb": float(data.get("ram_gb") or 0.0),
        "gpu_name": str(gpu.get("name") or "Unknown GPU"),
        "gpu_driver": str(gpu.get("driver") or ""),
        "gpu_vram_bytes": int(gpu.get("vram") or 0),
        "refresh_hz": max(refreshes) if refreshes else 0,
        "os": str(data.get("os") or fallback["os"]).strip(),
        "is_laptop": bool(data.get("is_laptop")),
        "model": str(data.get("model") or ""),
    }


def list_running_processes() -> set[str]:
    """Lower-cased image names currently running."""
    names: set[str] = set()
    if os.name != "nt":
        return names
    try:
        proc = subprocess.run(
            ["tasklist", "/FO", "CSV", "/NH"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return names
    for row in csv.reader(io.StringIO(proc.stdout or "")):
        if row and row[0]:
            names.add(row[0].strip().strip('"').lower())
    return names


def detect_running_overlays(running: set[str] | None = None) -> list[dict[str, Any]]:
    running = running if running is not None else list_running_processes()
    found = []
    seen: set[str] = set()
    for entry in KNOWN_OVERLAYS:
        proc_name = entry["process"].lower()
        if proc_name in running and proc_name not in seen:
            seen.add(proc_name)
            found.append({**entry, "running": True})
    # Collapse duplicate display names such as GameBar.exe + GameBarFTServer.exe
    collapsed: dict[str, dict[str, Any]] = {}
    for entry in found:
        key = entry["process"].lower()
        collapsed[key] = entry
    return list(collapsed.values())


def parse_mask(value: Any) -> int:
    if isinstance(value, int):
        mask = value
    else:
        try:
            mask = int(str(value).strip(), 0)
        except (TypeError, ValueError) as exc:
            raise ValueError("CPU affinity mask must be a number such as 0xFF") from exc
    if mask <= 0:
        raise ValueError("CPU affinity mask must be positive")
    return mask


def format_mask(mask: int) -> str:
    return f"0x{mask:X}"


def all_threads_mask(threads: int) -> int:
    threads = max(1, min(int(threads or 1), 64))
    return (1 << threads) - 1


def _base_tuning() -> dict[str, Any]:
    return dict(DEFAULT_TUNING)


def build_presets(system: dict[str, Any]) -> list[dict[str, Any]]:
    """Three tuning presets: detected auto, high-refresh laptop and 120 Hz desktop."""
    threads = int(system.get("threads") or 0)
    refresh = int(system.get("refresh_hz") or 0)
    if refresh >= 200:
        auto_cap = 120
    elif refresh > 60:
        auto_cap = refresh - 2
    else:
        auto_cap = 60
    auto_mask = "0xFF" if threads >= 8 else format_mask(all_threads_mask(threads))
    auto = _base_tuning()
    auto.update({"fps_cap_enabled": True, "fps_cap": auto_cap, "vsync": False, "display_mode": "fullscreen"})

    laptop = _base_tuning()
    laptop.update({"fps_cap_enabled": True, "fps_cap": 120, "vsync": False, "display_mode": "fullscreen"})

    desktop = _base_tuning()
    desktop.update({"fps_cap_enabled": True, "fps_cap": 117, "vsync": False, "display_mode": "fullscreen"})

    return [
        {
            "id": "auto",
            "label": "Auto",
            "subtitle": "Detected for this PC",
            "tuning": auto,
            "affinity_mask": auto_mask,
        },
        {
            "id": "laptop",
            "label": "Laptop preset",
            "subtitle": "120 FPS cap · 8-thread affinity · many-core CPUs",
            "tuning": laptop,
            "affinity_mask": "0xFF",
        },
        {
            "id": "desktop",
            "label": "Desktop preset",
            "subtitle": "117 FPS cap · 16-thread affinity · 120 Hz displays",
            "tuning": desktop,
            "affinity_mask": "0xFFFF",
        },
    ]
