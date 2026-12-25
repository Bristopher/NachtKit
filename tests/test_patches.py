from __future__ import annotations

import shutil
import zipfile
from pathlib import Path

import pytest

from nachtkit import patches
from nachtkit.state import Store


def test_patch_config_roundtrip(tmp_path: Path) -> None:
    cfg = patches.normalize_patch_config(
        {
            "playername": "x" * 40,
            "isfriendsonly": 0,
            "autoinstallmods": "yes",
            "networkpassword": "secret",
        }
    )
    assert len(cfg["playername"]) == 15
    assert cfg["isfriendsonly"] is False
    assert cfg["autoinstallmods"] is True
    written = patches.write_t7patch_config(tmp_path, cfg)
    assert written == cfg
    assert patches.read_t7patch_config(tmp_path) == cfg
    conf = (tmp_path / "t7patch.conf").read_text(encoding="utf-8")
    assert "playername=" + "x" * 15 in conf
    assert "isfriendsonly=0" in conf
    assert "autoinstallmods=1" in conf
    assert "networkpassword=secret" in conf


def test_install_t7patch_from_zip(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    store = Store(tmp_path / "data")
    zip_path = tmp_path / "patch.zip"
    with zipfile.ZipFile(zip_path, "w") as archive:
        archive.writestr("t7patch_3.13.Windows.Only/t7dwidm_protect.exe", "MZ-ish")
        archive.writestr("t7patch_3.13.Windows.Only/External.dll", "dll")

    def fake_download(url: str, dest: Path, log=None, label: str = "file") -> int:
        shutil.copy2(zip_path, dest)
        return dest.stat().st_size

    monkeypatch.setattr(patches, "_download", fake_download)
    release = {
        "tag": "v.3.13",
        "version": "3.13",
        "asset_name": "t7patch_3.13.Windows.Only.zip",
        "download_url": "https://example.invalid/patch.zip",
        "published_at": "2026-12-22T06:41:37Z",
        "html_url": "https://github.com/Scroptss/T7Patch/releases/tag/v.3.13",
    }
    logs: list[str] = []
    info = patches.install_t7patch(
        store,
        {"playername": "Player", "isfriendsonly": True, "autoinstallmods": False, "networkpassword": "pw"},
        release,
        logs.append,
    )
    assert info["version"] == "3.13"
    exe = Path(info["exe_path"])
    assert exe.name == "t7dwidm_protect.exe" and exe.exists()
    cfg = patches.read_t7patch_config(exe.parent)
    assert cfg and cfg["playername"] == "Player" and cfg["networkpassword"] == "pw"
    installed = patches.installed_t7patch(store)
    assert installed["installed"] is True
    assert installed["version"] == "3.13"
    assert store.get_settings()["t7patch_dir"] == str(exe.parent)
    assert any("T7Patch 3.13 installed" in line for line in logs)


def test_install_t7x_with_backup(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    store = Store(tmp_path / "data")
    game_dir = tmp_path / "game"
    game_dir.mkdir()
    (game_dir / "t7x.exe").write_bytes(b"old")

    def fake_download(url: str, dest: Path, log=None, label: str = "file") -> int:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"MZ" + b"0" * 300_000)
        return dest.stat().st_size

    monkeypatch.setattr(patches, "_download", fake_download)
    monkeypatch.setattr(
        patches,
        "t7x_remote_info",
        lambda: {"url": patches.T7X_URL, "size": 300002, "last_modified": "Mon", "etag": "abc"},
    )
    info = patches.install_t7x(store, game_dir, lambda _line: None)
    assert info["installed"] is True
    assert (game_dir / "t7x.exe").read_bytes().startswith(b"MZ")
    backups = list(game_dir.glob("t7x.exe.bak-*"))
    assert len(backups) == 1 and backups[0].read_bytes() == b"old"
    assert store.state["t7x"]["etag"] == "abc"
    assert patches.installed_t7x(store, game_dir)["installed"] is True


def test_install_t7x_rejects_bad_download(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    store = Store(tmp_path / "data")
    game_dir = tmp_path / "game"
    game_dir.mkdir()

    def fake_download(url: str, dest: Path, log=None, label: str = "file") -> int:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"not an exe")
        return 10

    monkeypatch.setattr(patches, "_download", fake_download)
    with pytest.raises(RuntimeError):
        patches.install_t7x(store, game_dir, lambda _line: None)
    assert not (game_dir / "t7x.exe").exists()
