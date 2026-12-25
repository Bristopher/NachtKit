from __future__ import annotations

import json
import urllib.error
import urllib.request

from nachtkit.bridge import BridgeServer
from nachtkit.jobs import Job, JobManager


def test_job_manager_runs_serially_and_records_errors() -> None:
    activity: list[tuple[str, str, str]] = []
    manager = JobManager(on_activity=lambda kind, text, level: activity.append((kind, text, level)))
    order: list[str] = []

    def first(job: Job) -> str:
        order.append("first")
        job.log("hello\nworld")
        job.set_progress(50, "half")
        return "one"

    def second(job: Job) -> None:
        order.append("second")
        raise RuntimeError("boom")

    manager.submit("workshop_download", "First", first)
    manager.submit("workshop_import", "Second", second)
    assert manager.wait_idle(timeout=5)
    assert order == ["first", "second"]
    snapshot = manager.snapshot()
    current = snapshot["current"]
    assert current and current["state"] == "error" and current["error"] == "boom"
    assert current["logs"][-1] == "ERROR: boom"
    assert snapshot["queued"] == 0
    assert any("Finished: First" in a[1] for a in activity)
    assert any("Failed: Second" in a[1] for a in activity)

    manager.clear_finished()
    assert manager.snapshot()["current"] is None


def test_bridge_server_endpoints() -> None:
    calls: list[tuple[str, str]] = []

    def on_install(item_id: str, source: str) -> dict[str, str]:
        calls.append((item_id, source))
        return {"job_id": "job123", "title": "Test Item"}

    server = BridgeServer(0, on_install, lambda: {"busy": False})
    port = server.start()
    assert port > 0
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def request(
        path: str, method: str = "GET", body: bytes | None = None, headers: dict[str, str] | None = None
    ):
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}", data=body, method=method, headers=headers or {}
        )
        try:
            with opener.open(req, timeout=5) as res:
                return res.status, res.read().decode("utf-8"), dict(res.headers)
        except urllib.error.HTTPError as err:
            return err.code, err.read().decode("utf-8"), dict(err.headers)

    try:
        status, text, _ = request("/api/ping")
        assert status == 200
        data = json.loads(text)
        assert data["ok"] is True and data["app"] == "NachtKit" and data["busy"] is False

        status, text, _ = request("/nachtkit-workshop.user.js")
        assert status == 200
        assert "NachtKit Workshop Bridge" in text
        assert str(port) in text and "__PORT__" not in text
        assert "X-NachtKit-Client" in text

        payload = json.dumps({"item_id": "1638465081"}).encode()
        status, text, _ = request(
            "/api/workshop/install", "POST", payload, {"Content-Type": "application/json"}
        )
        assert status == 403

        status, text, _ = request(
            "/api/workshop/install",
            "POST",
            payload,
            {"Content-Type": "application/json", "X-NachtKit-Client": "nachtkit-userscript"},
        )
        assert status == 202
        result = json.loads(text)
        assert result["ok"] is True and result["job_id"] == "job123"
        assert calls == [("1638465081", "userscript")]

        status, text, _ = request(
            "/api/workshop/install",
            "POST",
            json.dumps({"item_id": "bad"}).encode(),
            {"Content-Type": "application/json", "X-NachtKit-Client": "nachtkit-userscript"},
        )
        assert status == 400
        assert json.loads(text)["ok"] is False

        status, text, _ = request(
            "/api/workshop/install",
            "POST",
            json.dumps({"url": "https://steamcommunity.com/sharedfiles/filedetails/?id=2926551695"}).encode(),
            {"Content-Type": "application/json", "X-NachtKit-Client": "nachtkit-userscript"},
        )
        assert status == 202
        assert calls[-1] == ("2926551695", "userscript")
    finally:
        server.stop()
