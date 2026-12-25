"""Friend packs: small shareable invite codes carrying session settings and workshop item IDs."""

from __future__ import annotations

import base64
import binascii
import json
from typing import Any

from .state import utc_now
from .system_info import format_mask, parse_mask
from .tweaks import normalize_tuning

PREFIX = "NK1-"
MAX_ITEMS = 120
LAUNCH_MODES = ("t7patch", "t7x", "vanilla")


def _clean_item(raw: Any) -> dict[str, str] | None:
    if isinstance(raw, str):
        raw = {"id": raw}
    if not isinstance(raw, dict):
        return None
    item_id = str(raw.get("id") or raw.get("item_id") or "").strip()
    if not item_id.isdigit() or len(item_id) < 5:
        return None
    kind = str(raw.get("kind") or "unknown").lower()
    if kind not in ("map", "mod", "unknown"):
        kind = "unknown"
    return {
        "id": item_id[:20],
        "title": str(raw.get("title") or f"Workshop item {item_id}")[:120],
        "kind": kind,
    }


def clean_items(items: list[Any] | None) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for raw in items or []:
        item = _clean_item(raw)
        if item and item["id"] not in seen:
            seen.add(item["id"])
            out.append(item)
        if len(out) >= MAX_ITEMS:
            break
    return out


def _clean_launch(launch: Any) -> dict[str, Any] | None:
    if not isinstance(launch, dict):
        return None
    try:
        mask = format_mask(parse_mask(launch.get("affinity_mask", "0xFF")))
    except ValueError:
        mask = "0xFF"
    return {
        "pin_affinity": bool(launch.get("pin_affinity", True)),
        "affinity_mask": mask,
        "kill_overlays": bool(launch.get("kill_overlays", True)),
    }


def _clean_patch(patch: Any) -> dict[str, Any] | None:
    if not isinstance(patch, dict):
        return None
    return {
        "networkpassword": str(patch.get("networkpassword") or "")[:1023],
        "isfriendsonly": True,
        "autoinstallmods": False,
    }


def validate_pack(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("That is not a NachtKit friend pack")
    version = raw.get("version", 1)
    try:
        version = int(version)
    except (TypeError, ValueError):
        version = 1
    if version != 1:
        raise ValueError(f"Unsupported friend pack version: {version}")
    pack: dict[str, Any] = {
        "version": 1,
        "host": str(raw.get("host") or "A friend")[:60],
        "created_at": str(raw.get("created_at") or utc_now())[:40],
        "items": clean_items(raw.get("items") if isinstance(raw.get("items"), list) else []),
    }
    patch = _clean_patch(raw.get("t7patch"))
    if patch is not None:
        pack["t7patch"] = patch
    if isinstance(raw.get("tuning"), dict):
        pack["tuning"] = normalize_tuning(raw["tuning"])
    launch = _clean_launch(raw.get("launch"))
    if launch is not None:
        pack["launch"] = launch
    mode = str(raw.get("launch_mode") or "").lower()
    if mode in LAUNCH_MODES:
        pack["launch_mode"] = mode
    return pack


def build_pack(
    host: str,
    items: list[Any],
    patch_config: dict[str, Any] | None = None,
    tuning: dict[str, Any] | None = None,
    launch: dict[str, Any] | None = None,
    launch_mode: str | None = None,
    include_password: bool = True,
    include_tuning: bool = True,
) -> dict[str, Any]:
    raw: dict[str, Any] = {
        "version": 1,
        "host": host[:60],
        "created_at": utc_now(),
        "items": clean_items(items),
    }
    if include_password and patch_config is not None:
        raw["t7patch"] = _clean_patch(patch_config)
    if include_tuning:
        if tuning is not None:
            raw["tuning"] = normalize_tuning(tuning)
        if launch is not None:
            raw["launch"] = _clean_launch(launch)
        if launch_mode in LAUNCH_MODES:
            raw["launch_mode"] = launch_mode
    return validate_pack(raw)


def encode_pack(pack: dict[str, Any]) -> str:
    payload = json.dumps(validate_pack(pack), separators=(",", ":"), ensure_ascii=True, sort_keys=True)
    encoded = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii").rstrip("=")
    return PREFIX + encoded


def decode_pack(text: str) -> dict[str, Any]:
    raw = str(text or "").strip()
    if not raw:
        raise ValueError("Paste a friend pack code or open a .nachtkit file first")
    if raw.startswith(PREFIX):
        body = raw[len(PREFIX) :].strip()
        try:
            padded = body + "=" * (-len(body) % 4)
            decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
            data = json.loads(decoded)
        except (binascii.Error, UnicodeError, ValueError) as exc:
            raise ValueError("That friend pack code is damaged or incomplete") from exc
        return validate_pack(data)
    if raw.startswith("{"):
        try:
            return validate_pack(json.loads(raw))
        except ValueError as exc:
            raise ValueError("That .nachtkit file is not valid JSON") from exc
    raise ValueError("That does not look like a NachtKit friend pack code")


def invite_text(pack: dict[str, Any], code: str) -> str:
    lines = [
        f"NachtKit invite from {pack.get('host') or 'a friend'}",
        "",
        "1. Install Call of Duty: Black Ops III from Steam if you haven't already.",
        "2. Open NachtKit, go to Play together, paste the code below and press Review pack.",
        "3. Press Apply pack. NachtKit sets your T7Patch session and downloads any missing items.",
        "",
        code,
        "",
    ]
    patch = pack.get("t7patch")
    if isinstance(patch, dict):
        password = patch.get("networkpassword") or ""
        lines.append(f"Network password: {password if password else '(ask the host)'}")
    else:
        lines.append("Network password: ask the host, the pack does not include one.")
    items = pack.get("items") or []
    if items:
        lines.append(f"Items ({len(items)}):")
        for item in items:
            lines.append(f"  - {item.get('title')} ({item.get('id')})")
    return "\n".join(lines).strip() + "\n"
