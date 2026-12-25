from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

import pytest

from nachtkit import diagnostics, library, packs, shortcuts, updates, workshop, workshop_browser
from nachtkit.app import Api
from nachtkit.state import Store


def _item_source(tmp_path: Path, name: str = "zm_demo") -> Path:
    item = tmp_path / "source" / name
    (item / "zone").mkdir(parents=True, exist_ok=True)
    (item / "zone" / f"{name}.ff").write_bytes(b"ff" * 50)
    (item / "workshop.json").write_text(
        '{"Title": "Demo Map", "FolderName": "zm_demo", "Type": "map"}', encoding="utf-8"
    )
    return item


def test_toggle_disable_enable_and_rollback(tmp_path: Path) -> None:
    game = tmp_path / "game"
    game.mkdir()
    item = _item_source(tmp_path)
    first = library.import_item_dir(item, "111111", game)
    assert first["relative_path"] == "usermaps/zm_demo"
    assert first["disabled"] is False

    off = library.toggle_local_item(game, "usermaps/zm_demo", False)
    assert off["enabled"] is False
    assert not (game / "usermaps" / "zm_demo").exists()
    assert (game / library.DISABLED_DIRNAME / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff").exists()
    scan = library.scan_local_library(game, {})
    assert scan["total_items"] == 1
    assert scan["maps"][0]["enabled"] is False

    on = library.toggle_local_item(game, "usermaps/zm_demo", True)
    assert on["enabled"] is True
    assert (game / "usermaps" / "zm_demo").exists()

    # Update the content and import over it, keeping the previous version as rollback.
    (item / "zone" / "zm_demo.ff").write_bytes(b"new-version")
    second = library.import_item_dir(item, "111111", game, overwrite=True, keep_backup=True)
    assert second["backup_available"] is True
    assert (
        game / library.ROLLBACK_DIRNAME / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff"
    ).read_bytes() == b"ff" * 50
    assert (game / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff").read_bytes() == b"new-version"

    tracked = {"111111": {"relative_path": "usermaps/zm_demo", "kind": "map", "title": "Demo Map"}}
    scan2 = library.scan_local_library(game, tracked)
    assert scan2["maps"][0]["rollback_available"] is True

    rolled = library.rollback_local_item(game, "usermaps/zm_demo", True)
    assert rolled["rollback_available"] is True
    assert (game / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff").read_bytes() == b"ff" * 50
    assert (
        game / library.ROLLBACK_DIRNAME / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff"
    ).read_bytes() == b"new-version"

    assert library.delete_rollback(game, "usermaps/zm_demo") > 0
    assert not (game / library.ROLLBACK_DIRNAME / "usermaps" / "zm_demo").exists()


def test_workshop_pack_roundtrip_and_validation() -> None:
    pack = packs.build_pack(
        host="HostPC",
        items=[
            {"id": "1638465081", "title": "The Kermit Mod", "kind": "mod"},
            {"id": "1638465081", "title": "duplicate ignored", "kind": "mod"},
            {"id": "../../evil", "title": "bad", "kind": "map"},
        ],
        patch_config={"networkpassword": "nacht-secret", "isfriendsonly": False, "autoinstallmods": True},
        tuning={"fps_cap": 9999, "worker_threads": 99},
        launch={"pin_affinity": True, "affinity_mask": "0xFF", "kill_overlays": True},
        launch_mode="t7patch",
    )
    assert len(pack["items"]) == 1
    assert pack["t7patch"]["networkpassword"] == "nacht-secret"
    assert pack["t7patch"]["isfriendsonly"] is True
    assert pack["t7patch"]["autoinstallmods"] is False
    assert pack["tuning"]["fps_cap"] == 1000
    assert pack["tuning"]["worker_threads"] == 4
    code = packs.encode_pack(pack)
    assert code.startswith(packs.PREFIX)
    decoded = packs.decode_pack(code)
    assert decoded == pack
    assert packs.decode_pack(pack_json := __import__("json").dumps(pack)) == pack
    assert pack_json
    text = packs.invite_text(decoded, code)
    assert code in text and "nacht-secret" in text and "The Kermit Mod" in text
    with pytest.raises(ValueError):
        packs.decode_pack("not-a-pack")
    with pytest.raises(ValueError):
        packs.validate_pack({"version": 99, "items": []})


def test_diagnostics_redacts_secrets() -> None:
    state = {
        "app": {"version": "0.2.0", "userscript_source": "SECRET_SCRIPT"},
        "settings": {
            "t7patch": {"networkpassword": "TOP-SECRET-PASSWORD", "playername": "Player"},
            "launch": {"pin_affinity": True},
        },
        "system": {"hostname": "PC"},
        "game": {"installed": True},
        "t7patch": {
            "installed": True,
            "config": {"networkpassword": "TOP-SECRET-PASSWORD", "playername": "Player"},
        },
        "library": {"maps": [], "mods": []},
        "workshop": {},
        "tweaks": {},
        "bridge": {},
        "activity": [],
        "job": {"current": {"logs": ["ok"]}},
    }
    text = diagnostics.build_diagnostics(state)
    assert "TOP-SECRET-PASSWORD" not in text
    assert "SECRET_SCRIPT" not in text
    assert "[redacted]" in text
    assert "Player" in text


def test_workshop_browser_url_normalization() -> None:
    assert workshop_browser.browser_url("") == workshop_browser.DEFAULT_URL
    assert workshop_browser.browser_url("1638465081").endswith("id=1638465081")
    assert "id=1638465081" in workshop_browser.browser_url(
        "https://steamcommunity.com/sharedfiles/filedetails/?id=1638465081"
    )
    assert workshop_browser.browser_url("https://evil.example/?id=1638465081") == workshop_browser.DEFAULT_URL
    assert workshop_browser.browser_url("https://steamcommunity.com/app/311210/workshop/").startswith(
        "https://steamcommunity.com/app/311210"
    )
    assert "Download with NachtKit" in workshop_browser.INJECT_JS


def test_workshop_lookup_any_collection_and_batch(monkeypatch: pytest.MonkeyPatch) -> None:
    item = {
        "id": "111111",
        "result": 1,
        "title": "Demo Item",
        "file_size": 10,
        "time_updated": 123,
        "time_created": 1,
        "preview_url": "",
        "creator": "",
        "consumer_app_id": 311210,
        "banned": False,
        "visibility": 0,
        "description": "",
    }
    child = {**item, "id": "222222", "title": "Child Item"}
    monkeypatch.setattr(
        workshop, "fetch_details", lambda ids: {i: (child if i == "222222" else item) for i in ids}
    )
    monkeypatch.setattr(
        workshop, "fetch_collection", lambda item_id: ["222222"] if item_id == "111111" else None
    )
    result = workshop.lookup_any("https://steamcommunity.com/sharedfiles/filedetails/?id=111111")
    assert result["kind"] == "collection"
    assert result["title"] == "Demo Item"
    assert [i["id"] for i in result["items"]] == ["222222"]

    batch = workshop.lookup_any("111111\n222222")
    assert batch["kind"] == "batch"
    assert {i["id"] for i in batch["items"]} == {"111111", "222222"}


def _make_friend_api(tmp_path: Path, name: str = "friend") -> tuple[Api, Path]:
    store = Store(tmp_path / name / "data")
    game_dir = tmp_path / name / "game"
    (game_dir / "players").mkdir(parents=True)
    (game_dir / "BlackOps3.exe").write_bytes(b"MZ")
    (game_dir / "d3dcompiler_46.dll").write_bytes(b"dll")
    (game_dir / "players" / "config.ini").write_text(
        'MaxFPS = "0"\nVsync = "1"\nFullScreenMode = "1"\nWorkerThreads = "4"\n', encoding="utf-8"
    )
    (game_dir / "usermaps" / "zm_demo" / "zone").mkdir(parents=True)
    (game_dir / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff").write_bytes(b"12345")
    store.update_settings(
        {
            "game_dir": str(game_dir),
            "bridge_enabled": False,
            "t7patch": {
                "playername": "Friend",
                "networkpassword": "old",
                "isfriendsonly": False,
                "autoinstallmods": True,
            },
        }
    )
    system = {
        "hostname": "FRIENDPC",
        "cpu_name": "Test CPU",
        "cores": 8,
        "threads": 16,
        "ram_gb": 32.0,
        "gpu_name": "Test GPU",
        "gpu_driver": "1",
        "gpu_vram_bytes": 0,
        "refresh_hz": 144,
        "os": "Windows 11",
        "is_laptop": False,
        "model": "Test",
    }
    return Api(store=store, system=system), game_dir


def test_friend_pack_create_preview_apply(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    host, host_game = _make_friend_api(tmp_path, "host")
    host.store.set_tracked(
        "222222",
        {
            "id": "222222",
            "title": "Demo Map",
            "kind": "map",
            "relative_path": "usermaps/zm_demo",
            "time_updated": 500,
        },
    )
    host.store.update_settings(
        {
            "t7patch": {
                "playername": "Host",
                "networkpassword": "nacht-join-us",
                "isfriendsonly": True,
                "autoinstallmods": False,
            }
        }
    )
    host_config = host_game / "players" / "config.ini"
    host_config.write_text(
        'MaxFPS = "120"\nVsync = "0"\nFullScreenMode = "2"\nWorkerThreads = "2"\n', encoding="utf-8"
    )
    created = host.create_friend_pack({"item_ids": ["222222", "333333"]})
    assert created["ok"] is True
    data = created["data"]
    assert data["item_count"] == 1
    assert [i["id"] for i in data["pack"]["items"]] == ["222222"]
    assert data["pack"]["t7patch"]["networkpassword"] == "nacht-join-us"
    code = data["code"]

    friend, friend_game = _make_friend_api(tmp_path, "friend")
    monkeypatch.setattr(
        friend, "_cached_details", lambda ids: {"222222": {"id": "222222", "title": "Demo Map"}}
    )
    preview = friend.preview_friend_pack(code)
    assert preview["ok"] is True, preview
    assert preview["data"]["missing_count"] == 1
    assert preview["data"]["items"][0]["title"] == "Demo Map"

    queued: list[tuple[list[str], str]] = []
    monkeypatch.setattr(
        friend,
        "_submit_workshop_download_batch",
        lambda ids, source="batch", skip_existing=True: (queued.append((list(ids), source)), "job-1")[1],
    )
    applied = friend.apply_friend_pack(code)
    assert applied["ok"] is True, applied
    result = applied["data"]
    assert result["job_id"] == "job-1"
    assert queued == [(["222222"], "friend_pack")]
    settings = friend.store.get_settings()
    assert settings["t7patch"]["networkpassword"] == "nacht-join-us"
    assert settings["t7patch"]["isfriendsonly"] is True
    assert settings["t7patch"]["autoinstallmods"] is False
    assert settings["launch"]["affinity_mask"] == "0xFF"
    assert settings["launch_mode"] == "t7patch"
    text = (friend_game / "players" / "config.ini").read_text(encoding="utf-8")
    assert 'MaxFPS = "120"' in text  # host tuning came from defaults in host settings


def test_diagnostics_and_repair_api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    api, game_dir = _make_friend_api(tmp_path, "support")
    api.store.update_settings({"t7patch": {"networkpassword": "secret-abc"}})
    diag = api.get_diagnostics()
    assert diag["ok"] is True
    assert "secret-abc" not in diag["data"]["text"]
    saved = api.save_diagnostics()
    assert saved["ok"] is True and Path(saved["data"]["path"]).exists()

    monkeypatch.setattr(
        "nachtkit.app.set_fullscreen_optimizations", lambda game, disabled: {"disabled": True}
    )
    repaired = api.repair_setup()
    assert repaired["ok"] is True, repaired
    assert any("Re-applied tuning" in s for s in repaired["data"]["steps"])
    assert any("d3dcompiler_46.dll" in s for s in repaired["data"]["steps"])

    monkeypatch.setattr(
        "nachtkit.app.updates.check_for_update",
        lambda repo: {
            "configured": True,
            "repo": repo,
            "current_version": "test",
            "latest_version": "test",
            "update_available": False,
        },
    )
    update_info = api.check_app_update()
    assert update_info["ok"] is True and update_info["data"]["configured"] is True
    assert update_info["data"]["repo"] == "Bristopher/NachtKit"
    assert api.open_workshop_browser()["ok"] is False
    opened: list[str] = []
    monkeypatch.setattr("nachtkit.app.os.startfile", lambda url: opened.append(url))
    assert api.open_steam_install()["ok"] is True
    assert opened == ["steam://install/311210"]


def test_shortcuts_create_and_remove(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    desktop = tmp_path / "Desktop"
    programs = tmp_path / "Programs"
    monkeypatch.setattr(shortcuts, "desktop_dir", lambda: desktop)
    monkeypatch.setattr(shortcuts, "start_menu_dir", lambda: programs)
    assert shortcuts.status()["desktop"] is False
    result = shortcuts.set_shortcuts(True, True)
    assert result["status"]["desktop"] is True
    assert result["status"]["start_menu"] is True
    assert (desktop / "NachtKit.lnk").exists()
    assert (programs / "NachtKit.lnk").exists()
    # Calling it again or refreshing an update keeps one shortcut per location.
    shortcuts.set_shortcuts(True, True)
    assert [p.name for p in desktop.iterdir()] == ["NachtKit.lnk"]
    assert [p.name for p in programs.iterdir()] == ["NachtKit.lnk"]
    refreshed = shortcuts.refresh_existing()
    assert len(refreshed["refreshed"]) == 2
    assert [p.name for p in programs.iterdir()] == ["NachtKit.lnk"]
    result2 = shortcuts.set_shortcuts(False, False)
    assert result2["status"]["desktop"] is False
    assert result2["status"]["start_menu"] is False
    assert not (desktop / "NachtKit.lnk").exists()
    assert shortcuts.refresh_existing()["refreshed"] == []


def test_shortcuts_api_wrapper(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    api, _game = _make_friend_api(tmp_path, "shortcuts")
    called: list[tuple[bool, bool]] = []
    monkeypatch.setattr(
        "nachtkit.app.shortcuts.set_shortcuts",
        lambda desktop, start_menu: (called.append((desktop, start_menu)), {"status": {}})[1],
    )
    result = api.set_shortcuts(True, False)
    assert result["ok"] is True
    assert called == [(True, False)]


class _FakeResponse:
    def __init__(self, payload: dict) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self) -> bytes:
        return self._body


def test_update_version_and_github_check(monkeypatch: pytest.MonkeyPatch) -> None:
    assert updates.version_key("2026.12.24_22.47") > updates.version_key("2026.12.24_10.46")
    assert updates.normalize_tag_version("v2026.12.24_22.47") == "2026.12.24_22.47"
    release = {
        "tag_name": "v2026.12.25_09.00",
        "name": "NachtKit 2026.12.25_09.00",
        "html_url": "https://github.com/Bristopher/NachtKit/releases/tag/v2026.12.25_09.00",
        "published_at": "2026-12-25T09:00:00Z",
        "body": "Release notes",
        "assets": [
            {
                "name": "Source code (zip)",
                "size": 10,
                "browser_download_url": "https://example.invalid/src.zip",
            },
            {
                "name": "NachtKit-2026.12.25_09.00-win64.zip",
                "size": 14_000_000,
                "browser_download_url": "https://github.com/Bristopher/NachtKit/releases/download/v2026.12.25_09.00/NachtKit.zip",
                "digest": "",
            },
        ],
    }
    monkeypatch.setattr(updates.urllib.request, "urlopen", lambda request, timeout=0: _FakeResponse(release))
    monkeypatch.setattr(updates, "APP_VERSION", "2026.12.24_22.47")
    info = updates.check_for_update("Bristopher/NachtKit")
    assert info["configured"] is True
    assert info["update_available"] is True
    assert info["latest_version"] == "2026.12.25_09.00"
    assert info["asset_name"] == "NachtKit-2026.12.25_09.00-win64.zip"

    fetched = updates.fetch_latest_release("Bristopher/NachtKit")
    asset = updates.pick_windows_asset(fetched)
    assert asset and asset["name"].endswith("win64.zip")


def test_prepare_update_and_updater_script(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    zip_path = tmp_path / "release.zip"
    with zipfile.ZipFile(zip_path, "w") as archive:
        archive.writestr("NachtKit.exe", "MZ fake exe")
        archive.writestr("_internal/data.txt", "payload")
    size = zip_path.stat().st_size
    release = {
        "version": "2026.12.25_09.00",
        "tag": "v2026.12.25_09.00",
        "html_url": "https://github.com/Bristopher/NachtKit/releases/tag/v2026.12.25_09.00",
        "notes": "notes",
        "assets": [
            {
                "name": "NachtKit-2026.12.25_09.00-win64.zip",
                "size": size,
                "download_url": "https://example.invalid/release.zip",
                "digest": "",
            }
        ],
    }
    monkeypatch.setattr(updates, "fetch_latest_release", lambda repo: release)
    monkeypatch.setattr(updates, "pick_windows_asset", lambda rel: rel["assets"][0])
    monkeypatch.setattr(updates.sys, "frozen", True, raising=False)
    monkeypatch.setattr(updates, "APP_VERSION", "2026.12.24_22.47")

    def fake_download(url: str, dest: Path, log) -> str:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(zip_path.read_bytes())
        return "sha256:" + hashlib.sha256(zip_path.read_bytes()).hexdigest()

    monkeypatch.setattr(updates, "_download_asset", fake_download)
    prepared = updates.prepare_update("Bristopher/NachtKit", tmp_path / "storage")
    assert prepared["ready"] is True and prepared["version"] == "2026.12.25_09.00"
    source = Path(prepared["source_dir"])
    assert (source / "NachtKit.exe").exists()

    script = updates.write_updater_script(source, tmp_path / "app dir", prepared["version"])
    text = script.read_text(encoding="utf-8")
    assert "robocopy" in text and "NachtKit.exe" in text
    assert str(source) in text and str(tmp_path / "app dir") in text


def test_zip_slip_rejected(tmp_path: Path) -> None:
    bad = tmp_path / "bad.zip"
    with zipfile.ZipFile(bad, "w") as archive:
        archive.writestr("../evil.txt", "nope")
    with pytest.raises(RuntimeError):
        updates._extract_zip_safely(bad, tmp_path / "out")
