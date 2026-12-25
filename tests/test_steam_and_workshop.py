from __future__ import annotations

from pathlib import Path

import pytest

from nachtkit import steam, workshop


def test_parse_library_folders_and_unquote() -> None:
    text = """
    "libraryfolders"
    {
        "0" { "path" "C:\\\\Program Files (x86)\\\\Steam" }
        "1" { "path" "F:\\\\SteamLibrary" }
    }
    """
    paths = steam.parse_library_folders(text)
    assert [str(p) for p in paths] == [r"C:\Program Files (x86)\Steam", r"F:\SteamLibrary"]


def test_parse_acf_and_workshop_ids() -> None:
    acf = """
    "AppState"
    {
        "appid" "311210"
        "installdir" "Call of Duty Black Ops III"
        "buildid" "24784313"
        "SizeOnDisk" "62000000000"
    }
    """
    entries = steam.parse_acf_entries(acf)
    assert entries["buildid"] == "24784313"
    assert entries["installdir"] == "Call of Duty Black Ops III"

    workshop_acf = """
    "AppWorkshop"
    {
        "appid" "311210"
        "WorkshopItemsInstalled"
        {
            "1638465081" { "size" "100" }
            "2926551695" { "size" "200" }
        }
    }
    """
    assert steam.parse_workshop_acf_ids(workshop_acf) == ["1638465081", "2926551695"]


def test_find_game_across_libraries(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    steam_root = tmp_path / "steam"
    library = tmp_path / "lib2"
    game_dir = library / "steamapps" / "common" / "Call of Duty Black Ops III"
    game_dir.mkdir(parents=True)
    (game_dir / "BlackOps3.exe").write_bytes(b"MZ")
    (library / "steamapps").mkdir(parents=True, exist_ok=True)
    (library / "steamapps" / "appmanifest_311210.acf").write_text(
        '"AppState"\n{\n"appid" "311210"\n"installdir" "Call of Duty Black Ops III"\n'
        '"buildid" "24784313"\n"SizeOnDisk" "62000000000"\n}\n',
        encoding="utf-8",
    )
    workshop_dir = library / "steamapps" / "workshop" / "content" / "311210" / "1638465081"
    workshop_dir.mkdir(parents=True)
    acf = library / "steamapps" / "workshop" / "appworkshop_311210.acf"
    acf.write_text(
        '"AppWorkshop"\n{\n"appid" "311210"\n"1638465081"\n{\n"size" "1"\n}\n}\n', encoding="utf-8"
    )
    (steam_root / "steamapps").mkdir(parents=True)
    vdf = steam_root / "steamapps" / "libraryfolders.vdf"
    escaped = str(library).replace("\\", "\\\\")
    vdf.write_text(f'"libraryfolders"\n{{\n"1" {{ "path" "{escaped}" }}\n}}\n', encoding="utf-8")

    monkeypatch.setattr(steam, "detect_steam_root", lambda: steam_root)
    found = steam.find_game({})
    assert found["installed"] is True
    assert found["has_exe"] is True
    assert Path(found["game_dir"]) == game_dir
    assert found["build_id"] == "24784313"
    assert Path(found["workshop_dir"]) == library / "steamapps" / "workshop" / "content" / "311210"
    assert found["workshop_acf_ids"] == ["1638465081"]

    override = tmp_path / "custom game"
    override.mkdir()
    (override / "BlackOps3.exe").write_bytes(b"MZ")
    found_override = steam.find_game({"game_dir": str(override)})
    assert Path(found_override["game_dir"]) == override
    assert found_override["installed"] is True


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("1638465081", "1638465081"),
        ("https://steamcommunity.com/sharedfiles/filedetails/?id=1638465081", "1638465081"),
        ("https://steamcommunity.com/sharedfiles/filedetails/?id=1638465081&searchtext=x", "1638465081"),
        ("steam://url/CommunityFilePage/2926551695", "2926551695"),
        ("not an id", None),
        ("", None),
    ],
)
def test_parse_item_id(query: str, expected: str | None) -> None:
    assert workshop.parse_item_id(query) == expected
