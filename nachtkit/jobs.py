from __future__ import annotations

import copy
import threading
import time
import uuid
from collections import deque
from collections.abc import Callable
from typing import Any

from .state import utc_now


class Job:
    def __init__(self, job_id: str, kind: str, title: str, meta: dict[str, Any] | None = None) -> None:
        self.id = job_id
        self.kind = kind
        self.title = title
        self.meta = meta or {}
        self.state = "queued"
        self.progress: int | None = None
        self.message = "Queued"
        self.logs: list[str] = []
        self.result: Any = None
        self.error: str | None = None
        self.created_at = utc_now()
        self.started_at: str | None = None
        self.finished_at: str | None = None
        self._lock = threading.Lock()

    def log(self, line: str) -> None:
        with self._lock:
            for raw in str(line).splitlines() or [""]:
                self.logs.append(raw)
            if len(self.logs) > 400:
                del self.logs[:-400]

    def set_progress(self, progress: int | None, message: str | None = None) -> None:
        with self._lock:
            self.progress = progress
            if message is not None:
                self.message = message

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "id": self.id,
                "kind": self.kind,
                "title": self.title,
                "meta": copy.deepcopy(self.meta),
                "state": self.state,
                "progress": self.progress,
                "message": self.message,
                "logs": list(self.logs),
                "result": self.result,
                "error": self.error,
                "created_at": self.created_at,
                "started_at": self.started_at,
                "finished_at": self.finished_at,
            }


class JobManager:
    """One serial worker thread; only the latest job is exposed as the snapshot."""

    def __init__(self, on_activity: Callable[[str, str, str], None] | None = None) -> None:
        self._queue: deque[tuple[Job, Callable[[Job], Any]]] = deque()
        self._current: Job | None = None
        self._lock = threading.RLock()
        self._cond = threading.Condition(self._lock)
        self._worker: threading.Thread | None = None
        self._on_activity = on_activity

    def submit(
        self, kind: str, title: str, fn: Callable[[Job], Any], meta: dict[str, Any] | None = None
    ) -> str:
        job = Job(uuid.uuid4().hex[:10], kind, title, meta)
        with self._cond:
            self._queue.append((job, fn))
            self._ensure_worker()
            self._cond.notify_all()
            len(self._queue)
        if self._on_activity:
            self._on_activity(kind, f"Queued: {title}", "info")
        return job.id

    def _ensure_worker(self) -> None:
        if self._worker is None or not self._worker.is_alive():
            self._worker = threading.Thread(target=self._run, daemon=True, name="nachtkit-jobs")
            self._worker.start()

    def _run(self) -> None:
        while True:
            with self._cond:
                while not self._queue:
                    self._cond.wait(timeout=0.5)
                job, fn = self._queue.popleft()
                self._current = job
                job.state = "running"
                job.started_at = utc_now()
                job.message = "Working"
            try:
                result = fn(job)
                job.result = result
                job.state = "done"
                job.progress = 100
                job.message = "Done"
                job.finished_at = utc_now()
                if self._on_activity:
                    self._on_activity(job.kind, f"Finished: {job.title}", "success")
            except Exception as exc:  # noqa: BLE001 - surfaced to the UI
                job.error = str(exc)
                job.state = "error"
                job.message = "Failed"
                job.finished_at = utc_now()
                job.log(f"ERROR: {exc}")
                if self._on_activity:
                    self._on_activity(job.kind, f"Failed: {job.title} ({exc})", "error")

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "current": self._current.snapshot() if self._current else None,
                "queued": len(self._queue),
            }

    def clear_finished(self) -> None:
        with self._lock:
            if self._current is not None and self._current.state in ("done", "error"):
                self._current = None

    def wait_idle(self, timeout: float = 10.0) -> bool:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            with self._lock:
                if self._current is None or self._current.state in ("done", "error"):
                    if not self._queue:
                        return True
            time.sleep(0.05)
        return False

    def current_state(self) -> str | None:
        with self._lock:
            return self._current.state if self._current else None

    def is_busy(self) -> bool:
        with self._lock:
            return bool(self._queue) or (
                self._current is not None and self._current.state in ("queued", "running")
            )
