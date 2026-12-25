from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

BO3_APP_ID = 311210
DETAILS_URL = "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/"
COLLECTION_URL = "https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/"
USER_AGENT = "NachtKit/0.1 (+https://github.com/)"


class WorkshopError(RuntimeError):
    pass


def parse_item_id(query: str) -> str | None:
    """Accept an id, a workshop URL, a steam:// URL or an id embedded in pasted text."""
    text = str(query or "").strip()
    if not text:
        return None
    if re.fullmatch(r"\d{5,}", text):
        return text
    match = re.search(r"[?&]id=(\d{5,})", text)
    if match:
        return match.group(1)
    match = re.search(r"(?:CommunityFilePage|PublishedFile|workshop_download_item[^\d]+)/?(\d{5,})", text)
    if match:
        return match.group(1)
    match = re.search(r"\b(\d{7,})\b", text)
    return match.group(1) if match else None


def parse_item_ids(text: str) -> list[str]:
    """Extract every workshop id from URLs or bare ids pasted on separate lines."""
    raw = str(text or "")
    found: list[str] = []
    for match in re.finditer(r"[?&]id=(\d{5,})", raw):
        value = match.group(1)
        if value not in found:
            found.append(value)
    for match in re.finditer(r"CommunityFilePage/(\d{5,})", raw):
        value = match.group(1)
        if value not in found:
            found.append(value)
    for match in re.finditer(r"(?<!\d)(\d{6,})(?!\d)", raw):
        value = match.group(1)
        if value not in found:
            found.append(value)
    return found


def _post_details(ids: list[str]) -> dict[str, Any]:
    form: dict[str, str] = {"itemcount": str(len(ids))}
    for index, item_id in enumerate(ids):
        form[f"publishedfileids[{index}]"] = item_id
    data = urllib.parse.urlencode(form).encode("utf-8")
    request = urllib.request.Request(
        DETAILS_URL,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            payload = json.loads(response.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise WorkshopError(f"Steam Workshop lookup failed: {exc}") from exc
    details = payload.get("response", {}).get("publishedfiledetails")
    if not isinstance(details, list):
        raise WorkshopError("Steam Workshop lookup returned an unexpected response")
    return {"details": details}


def fetch_details(ids: list[str]) -> dict[str, dict[str, Any]]:
    """Fetch and normalize published file details in batches of 50."""
    unique = []
    for item_id in ids:
        parsed = parse_item_id(str(item_id))
        if parsed and parsed not in unique:
            unique.append(parsed)
    result: dict[str, dict[str, Any]] = {}
    for start in range(0, len(unique), 50):
        batch = unique[start : start + 50]
        raw = _post_details(batch)["details"]
        for entry in raw:
            item_id = str(entry.get("publishedfileid", ""))
            if not item_id:
                continue
            result[item_id] = {
                "id": item_id,
                "result": int(entry.get("result", 0) or 0),
                "title": entry.get("title") or f"Workshop item {item_id}",
                "file_size": int(entry.get("file_size", 0) or 0),
                "time_updated": int(entry.get("time_updated", 0) or 0),
                "time_created": int(entry.get("time_created", 0) or 0),
                "preview_url": entry.get("preview_url") or "",
                "creator": entry.get("creator") or "",
                "consumer_app_id": int(entry.get("consumer_app_id", 0) or 0),
                "banned": bool(entry.get("banned", False)),
                "visibility": int(entry.get("visibility", 0) or 0),
                "description": (entry.get("file_description") or "")[:600],
            }
    return result


def fetch_collection(item_id: str) -> list[str] | None:
    """Return child workshop ids when item_id is a collection, otherwise None."""
    data = urllib.parse.urlencode({"collectioncount": "1", "publishedfileids[0]": str(item_id)}).encode(
        "utf-8"
    )
    request = urllib.request.Request(
        COLLECTION_URL,
        data=data,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            payload = json.loads(response.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise WorkshopError(f"Steam Workshop collection lookup failed: {exc}") from exc
    details = payload.get("response", {}).get("collectiondetails")
    if not isinstance(details, list) or not details:
        return None
    entry = details[0]
    if int(entry.get("result", 0) or 0) != 1:
        return None
    children = entry.get("children") or []
    ordered = sorted(children, key=lambda c: int(c.get("sortorder", 0) or 0))
    ids: list[str] = []
    for child in ordered:
        value = str(child.get("publishedfileid") or "")
        if value.isdigit() and value not in ids:
            ids.append(value)
    return ids or None


def _lookup_item_details(item_id: str) -> dict[str, Any] | None:
    details = fetch_details([item_id])
    return details.get(item_id)


def _valid_item(item: dict[str, Any] | None) -> bool:
    if not item:
        return False
    if item.get("result") != 1:
        return False
    app_id = int(item.get("consumer_app_id") or 0)
    return not app_id or app_id == BO3_APP_ID


def lookup(query: str) -> dict[str, Any]:
    """Resolve a single workshop item id or URL to its details."""
    item_id = parse_item_id(query)
    if not item_id:
        raise WorkshopError("That does not look like a Steam Workshop item ID or link")
    item = _lookup_item_details(item_id)
    if not item:
        raise WorkshopError("Steam did not return details for that item")
    if item["consumer_app_id"] and item["consumer_app_id"] != BO3_APP_ID:
        raise WorkshopError("That workshop item does not belong to Call of Duty: Black Ops III")
    if item["result"] != 1:
        raise WorkshopError("That workshop item is not visible or does not exist")
    return item


def lookup_any(query: str) -> dict[str, Any]:
    """Resolve one item, a collection, or several pasted URLs/IDs at once.

    Returns one of:
      {"kind": "item", "item": {...}}
      {"kind": "collection", "id": ..., "title": ..., "description": ..., "items": [...]}
      {"kind": "batch", "items": [...]}
    """
    ids = parse_item_ids(query)
    if not ids:
        raise WorkshopError("That does not look like a Steam Workshop item ID or link")
    if len(ids) > 1:
        details = fetch_details(ids)
        items = [details[i] for i in ids if _valid_item(details.get(i))]
        if not items:
            raise WorkshopError("None of those workshop items are visible Black Ops III items")
        return {"kind": "batch", "items": items}

    item_id = ids[0]
    item = _lookup_item_details(item_id)
    children = fetch_collection(item_id)
    if children:
        child_details = fetch_details(children)
        items = [child_details[cid] for cid in children if _valid_item(child_details.get(cid))]
        title = item["title"] if _valid_item(item) and item else f"Workshop collection {item_id}"
        description = (item or {}).get("description", "") if _valid_item(item) else ""
        return {
            "kind": "collection",
            "id": item_id,
            "title": title,
            "description": description,
            "items": items,
            "child_count": len(items),
        }

    if not item:
        raise WorkshopError("Steam did not return details for that item")
    if item["consumer_app_id"] and item["consumer_app_id"] != BO3_APP_ID:
        raise WorkshopError("That workshop item does not belong to Call of Duty: Black Ops III")
    if item["result"] != 1:
        raise WorkshopError("That workshop item is not visible or does not exist")
    return {"kind": "item", "item": item}
