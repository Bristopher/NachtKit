from __future__ import annotations

from pathlib import Path

import pytest

from nachtkit import library


def _make_map_item(root: Path, item_id: str, name: str = "zm_test") -> Path:
    item = root / item_id
    zone = item / "zone"
    zone.mkdir(parents=True)
    (zone / f"{name}.ff").write_bytes(b"ff" * 100)
    (zone / f"en_{name}.ff").write_bytes(b"en" * 10)
    (zone / f"{name}.xpak").write_bytes(b"xpak" * 50)
    return item


def _make_mod_item(root: Path, item_id: str, mod_name: str = "My Mod") -> Path:
    item = root / item_id
    (item / "zone").mkdir(parents=True)
    (item / "mod.json").write_text('{"name": "My Mod"}', encoding="utf-8")
    (item / "workshop.json").write_text("{}", encoding="utf-8")
    (item / "zone" / "zm_mod.ff").write_bytes(b"modff")
    return item


def test_plan_detects_map_and_mod(tmp_path: Path) -> None:
    workshop_dir = tmp_path / "workshop"
    map_item = _make_map_item(workshop_dir, "111111")
    plan = library.plan_workshop_item(map_item)
    assert plan["kind"] == "map"
    assert plan["name"] == "zm_test"
    assert plan["relative_path"] == "usermaps/zm_test"
    assert plan["wrap_zone"] is False

    mod_item = _make_mod_item(workshop_dir, "222222")
    plan = library.plan_workshop_item(mod_item)
    assert plan["kind"] == "mod"
    assert plan["name"] == "My Mod"
    assert plan["relative_path"] == "mods/My Mod"


def test_plan_uses_workshop_json_for_mods_like_kermit(tmp_path: Path) -> None:
    item = tmp_path / "1638465081"
    (item / "snd" / "all").mkdir(parents=True)
    (item / "workshop.json").write_text(
        '{"Title": "The Kermit Mod", "FolderName": "zm_kermit", "Type": "mod"}', encoding="utf-8"
    )
    (item / "zm_mod.ff").write_bytes(b"ff")
    (item / "zm_mod.xpak").write_bytes(b"xpak")
    plan = library.plan_workshop_item(item)
    assert plan["kind"] == "mod"
    assert plan["name"] == "The Kermit Mod"
    assert plan["relative_path"] == "mods/zm_kermit"
    assert plan["wrap_zone"] is False

    game_dir = tmp_path / "game"
    game_dir.mkdir()
    result = library.import_item_dir(item, "1638465081", game_dir)
    target = game_dir / "mods" / "zm_kermit"
    assert result["relative_path"] == "mods/zm_kermit"
    assert (target / "zm_mod.ff").exists()
    assert (target / "workshop.json").exists()
    assert not (target / "zone").exists()


def test_plan_uses_workshop_json_for_maps(tmp_path: Path) -> None:
    item = tmp_path / "3373649394"
    item.mkdir()
    (item / "workshop.json").write_text(
        '{"Title": "Mob of the Dead", "FolderName": "zm_prison", "Type": "map"}', encoding="utf-8"
    )
    (item / "zm_prison.ff").write_bytes(b"ff")
    (item / "zm_prison.xpak").write_bytes(b"xpak")
    plan = library.plan_workshop_item(item)
    assert plan["kind"] == "map"
    assert plan["folder"] == "zm_prison"
    assert plan["relative_path"] == "usermaps/zm_prison"
    assert plan["wrap_zone"] is True

    game_dir = tmp_path / "game"
    game_dir.mkdir()
    result = library.import_item_dir(item, "3373649394", game_dir)
    assert (game_dir / "usermaps" / "zm_prison" / "zone" / "zm_prison.ff").exists()
    assert result["kind"] == "map"


def test_plan_detects_loose_ff_and_missing(tmp_path: Path) -> None:
    loose = tmp_path / "loose"
    loose.mkdir()
    (loose / "zm_loose.ff").write_bytes(b"x")
    plan = library.plan_workshop_item(loose)
    assert plan["kind"] == "map"
    assert plan["name"] == "zm_loose"
    assert plan["wrap_zone"] is True

    empty = tmp_path / "empty"
    empty.mkdir()
    with pytest.raises(ValueError):
        library.plan_workshop_item(empty)


def test_import_map_mod_and_unique_names(tmp_path: Path) -> None:
    workshop_dir = tmp_path / "workshop"
    game_dir = tmp_path / "game"
    game_dir.mkdir()
    map_item = _make_map_item(workshop_dir, "111111")
    result = library.import_item_dir(map_item, "111111", game_dir)
    assert result["kind"] == "map"
    assert result["relative_path"] == "usermaps/zm_test"
    assert (game_dir / "usermaps" / "zm_test" / "zone" / "zm_test.ff").exists()
    assert map_item.exists()  # copy, not move

    second = library.import_item_dir(map_item, "111111", game_dir)
    assert second["relative_path"] == "usermaps/zm_test (2)"

    mod_item = _make_mod_item(workshop_dir, "222222")
    mod_result = library.import_item_dir(mod_item, "222222", game_dir)
    assert mod_result["relative_path"] == "mods/My Mod"
    assert (game_dir / "mods" / "My Mod" / "mod.json").exists()

    loose = tmp_path / "loose"
    loose.mkdir()
    (loose / "zm_loose.ff").write_bytes(b"x")
    loose_result = library.import_item_dir(loose, "333333", game_dir)
    assert (game_dir / "usermaps" / "zm_loose" / "zone" / "zm_loose.ff").exists()
    assert loose_result["relative_path"] == "usermaps/zm_loose"


def test_import_overwrite_and_move(tmp_path: Path) -> None:
    workshop_dir = tmp_path / "workshop"
    game_dir = tmp_path / "game"
    game_dir.mkdir()
    item = _make_map_item(workshop_dir, "111111")
    library.import_item_dir(item, "111111", game_dir)
    (item / "zone" / "zm_test.ff").write_bytes(b"new-version")
    result = library.import_item_dir(item, "111111", game_dir, overwrite=True, move=True)
    assert result["overwritten"] is True
    assert result["moved"] is True
    assert not item.exists()
    assert (game_dir / "usermaps" / "zm_test" / "zone" / "zm_test.ff").read_bytes() == b"new-version"
    assert not list((game_dir / "usermaps").glob("*.nachtkit-old-*"))


def test_scan_local_library_with_tracked(tmp_path: Path) -> None:
    game_dir = tmp_path / "game"
    (game_dir / "usermaps" / "zm_test" / "zone").mkdir(parents=True)
    (game_dir / "usermaps" / "zm_test" / "zone" / "zm_test.ff").write_bytes(b"1234")
    (game_dir / "mods" / "CoolMod" / "zone").mkdir(parents=True)
    (game_dir / "mods" / "CoolMod" / "mod.json").write_text('{"name": "Cool Mod Name"}', encoding="utf-8")
    tracked = {
        "111111": {
            "id": "111111",
            "title": "Test Map Title",
            "kind": "map",
            "relative_path": "usermaps/zm_test",
            "update_available": True,
        }
    }
    result = library.scan_local_library(game_dir, tracked)
    assert result["total_items"] == 2
    map_item = result["maps"][0]
    assert map_item["item_id"] == "111111"
    assert map_item["title"] == "Test Map Title"
    assert map_item["update_available"] is True
    assert map_item["size_bytes"] == 4
    assert result["mods"][0]["title"] == "Cool Mod Name"


def test_find_workshop_items_and_safe_rmtree(tmp_path: Path) -> None:
    workshop_dir = tmp_path / "workshop" / "311210"
    _make_map_item(workshop_dir, "111111")
    _make_mod_item(workshop_dir, "222222")
    items = library.find_workshop_items(workshop_dir)
    assert {i["item_id"] for i in items} == {"111111", "222222"}
    assert {i["kind"] for i in items} == {"map", "mod"}

    freed = library.safe_rmtree(workshop_dir / "111111", [workshop_dir])
    assert freed > 0
    assert not (workshop_dir / "111111").exists()
    with pytest.raises(ValueError):
        library.safe_rmtree(workshop_dir, [workshop_dir])
    outside = tmp_path / "outside"
    outside.mkdir()
    with pytest.raises(ValueError):
        library.safe_rmtree(outside, [workshop_dir])
