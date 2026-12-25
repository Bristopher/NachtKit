from __future__ import annotations

from pathlib import Path

import pytest

from nachtkit import launcher


def test_launch_vanilla_and_t7patch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    game_dir = tmp_path / "game"
    game_dir.mkdir()
    started_urls: list[str] = []
    monkeypatch.setattr(launcher.os, "startfile", lambda url: started_urls.append(url))
    monkeypatch.setattr(launcher.time, "sleep", lambda _seconds: None)

    result = launcher.launch_game(
        "vanilla", game_dir, None, None, None, {"pin_affinity": False, "kill_overlays": False}
    )
    assert started_urls == [launcher.STEAM_RUN_URL]
    assert result["mode"] == "vanilla"

    patch_dir = tmp_path / "patch"
    patch_dir.mkdir()
    patch_exe = patch_dir / "t7dwidm_protect.exe"
    patch_exe.write_bytes(b"x")
    popen_calls: list[list[str]] = []

    class FakeProc:
        pass

    monkeypatch.setattr(
        launcher.subprocess, "Popen", lambda args, **kwargs: (popen_calls.append(list(args)), FakeProc())[1]
    )
    result2 = launcher.launch_game(
        "t7patch", game_dir, patch_exe, None, patch_dir, {"pin_affinity": False, "kill_overlays": False}
    )
    assert popen_calls == [[str(patch_exe)]]
    assert len(started_urls) == 2
    assert result2["mode"] == "t7patch"

    with pytest.raises(RuntimeError):
        launcher.launch_game(
            "t7patch", game_dir, None, None, None, {"pin_affinity": False, "kill_overlays": False}
        )
    with pytest.raises(RuntimeError):
        launcher.launch_game(
            "t7x", game_dir, None, None, None, {"pin_affinity": False, "kill_overlays": False}
        )


def test_kill_overlays_is_allowlisted(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[list[str]] = []

    class Proc:
        returncode = 0

    def fake_run(args, **kwargs):
        calls.append(list(args))
        return Proc()

    monkeypatch.setattr(launcher.subprocess, "run", fake_run)
    killed = launcher.kill_overlay_processes(
        ["Discord.exe", "explorer.exe", "discord.exe"], lambda _line: None
    )
    assert killed == ["Discord.exe"]
    assert len(calls) == 1
    assert calls[0] == ["taskkill", "/IM", "Discord.exe", "/F"]
