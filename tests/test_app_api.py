from __future__ import annotations

from pathlib import Path

from nachtkit.app import Api
from nachtkit.state import Store


def _make_api(tmp_path: Path) -> tuple[Api, Path]:
    store = Store(tmp_path / "data")
    game_dir = tmp_path / "game"
    (game_dir / "players").mkdir(parents=True)
    (game_dir / "BlackOps3.exe").write_bytes(b"MZ")
    (game_dir / "d3dcompiler_46.dll").write_bytes(b"dll")
    (game_dir / "players" / "config.ini").write_text(
        'MaxFPS = "0"\nVsync = "1"\nFullScreenMode = "1"\nWorkerThreads = "4"\n', encoding="utf-8"
    )
    (game_dir / "usermaps" / "zm_demo" / "zone").mkdir(parents=True)
    (game_dir / "usermaps" / "zm_demo" / "zone" / "zm_demo.ff").write_bytes(b"12345")
    store.update_settings({"game_dir": str(game_dir)})
    system = {
        "hostname": "TESTPC",
        "cpu_name": "Test CPU",
        "cores": 8,
        "threads": 16,
        "ram_gb": 32.0,
        "gpu_name": "Test GPU",
        "gpu_driver": "1.0",
        "gpu_vram_bytes": 0,
        "refresh_hz": 144,
        "os": "Windows 11",
        "is_laptop": False,
        "model": "Test",
    }
    api = Api(store=store, system=system)
    return api, game_dir


def test_local_state_shape_and_settings(tmp_path: Path) -> None:
    api, game_dir = _make_api(tmp_path)
    result = api.get_local_state()
    assert result["ok"] is True, result
    state = result["data"]
    assert state["game"]["installed"] is True
    assert state["library"]["total_items"] == 1
    assert state["tweaks"]["config_exists"] is True
    assert state["tweaks"]["tuning"]["worker_threads"] == 4
    assert state["system"]["overlays_running"] is not None
    assert {p["id"] for p in state["presets"]} == {"auto", "laptop", "desktop"}

    saved = api.save_settings({"theme": "light", "tuning": {"fps_cap": 9999}})
    assert saved["ok"] is True
    assert saved["data"]["settings"]["theme"] == "light"
    assert saved["data"]["settings"]["tuning"]["fps_cap"] == 1000
    assert api.get_local_state()["data"]["settings"]["theme"] == "light"


def test_tuning_and_d3d_toggles(tmp_path: Path) -> None:
    api, game_dir = _make_api(tmp_path)
    tuning = {
        "fps_cap_enabled": True,
        "fps_cap": 117,
        "vsync": False,
        "display_mode": "borderless",
        "worker_threads": 2,
        "smooth_framerate": False,
        "max_frame_latency": 0,
        "serialize_render": False,
        "restrict_graphics_options": False,
    }
    result = api.apply_tuning(tuning)
    assert result["ok"] is True, result
    data = result["data"]
    assert data["changed"]
    assert Path(data["backup"]).exists()
    assert 'MaxFPS = "117"' in (game_dir / "players" / "config.ini").read_text(encoding="utf-8")

    renamed = api.set_d3dcompiler(True)
    assert renamed["ok"] is True and renamed["data"]["state"] == "renamed"
    restored = api.set_d3dcompiler(False)
    assert restored["data"]["state"] == "present"

    backup_restore = api.restore_config_backup()
    assert backup_restore["ok"] is True
    assert 'MaxFPS = "0"' in (game_dir / "players" / "config.ini").read_text(encoding="utf-8")


def test_t7patch_config_and_deletion(tmp_path: Path) -> None:
    api, game_dir = _make_api(tmp_path)
    saved = api.save_t7patch_config(
        {"playername": "Player", "isfriendsonly": True, "autoinstallmods": False, "networkpassword": "pw"}
    )
    assert saved["ok"] is True
    assert api.store.get_settings()["t7patch"]["playername"] == "Player"
    assert saved["data"]["written"] is False

    deleted = api.delete_local_item("usermaps/zm_demo")
    assert deleted["ok"] is True
    assert deleted["data"]["freed_bytes"] == 5
    assert not (game_dir / "usermaps" / "zm_demo").exists()
    bad = api.delete_local_item("players/config.ini")
    assert bad["ok"] is False

    bad_mode = api.launch("nope")
    assert bad_mode["ok"] is False
    assert "Unknown launch mode" in bad_mode["error"]


def test_missing_game_is_reported_not_guessed(tmp_path: Path) -> None:
    store = Store(tmp_path / "data")
    api = Api(
        store=store, system={"hostname": "X", "threads": 8, "cores": 4, "refresh_hz": 60, "is_laptop": False}
    )
    result = api.get_local_state()
    assert result["ok"] is True
    assert result["data"]["game"]["installed"] is False
    assert result["data"]["library"]["total_items"] == 0
    assert api.apply_tuning({})["ok"] is False
