import sys
import threading
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.inpaint_worker import InpaintWorker


def test_spawn_persists_recovers_and_unloads():
    worker = InpaintWorker()
    try:
        assert worker.call("loaded") == []
        pid = worker.pid
        assert worker.call("loaded") == []
        assert worker.pid == pid
        with pytest.raises(RuntimeError, match="Unknown inpaint model"):
            worker.call("inpaint", {"image_path": "unused", "boxes": [], "model": "invalid", "ep": None})
        assert worker.call("loaded") == []
        worker.call("unload", None)
        assert worker.call("loaded") == []
    finally:
        worker.close()
    assert worker.pid is None


def test_spawn_inpaint_progress_and_output(tmp_path):
    import cv2 as cv
    import numpy as np

    image = np.full((120, 240, 3), 245, dtype=np.uint8)
    cv.putText(image, "TEST", (65, 74), cv.FONT_HERSHEY_SIMPLEX, 1, (20, 20, 20), 2)
    image_path = tmp_path / "bubble.png"
    cv.imwrite(str(image_path), image)
    progress = []
    worker = InpaintWorker()
    try:
        patches = worker.call("inpaint", {
            "image_path": str(image_path),
            "boxes": [{"x": 55, "y": 45, "w": 130, "h": 40, "type": "text_bubble"}],
            "model": "lama", "output_dir": tmp_path / "patches", "ep": "cpu",
        }, progress=lambda current, total: progress.append((current, total)))
        assert len(patches) == 1
        assert (tmp_path / "patches" / "patch_000.png").is_file()
        assert progress == [(1, 1)]
    finally:
        worker.close()


def test_concurrent_calls_are_serialized():
    worker = InpaintWorker()
    errors = []
    def run():
        try:
            for _ in range(3):
                assert worker.call("loaded") == []
        except Exception as exc:
            errors.append(exc)
    threads = [threading.Thread(target=run) for _ in range(3)]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=30)
        assert not any(thread.is_alive() for thread in threads)
        assert not errors
    finally:
        worker.close()


def _busy_child(connection):
    connection.recv()
    connection.send(("progress", (1, 1)))
    while True:
        pass


def test_close_interrupts_busy_spawned_worker_and_parent_remains_responsive(monkeypatch):
    import services.inpaint_worker as module

    monkeypatch.setattr(module, "_serve", _busy_child)
    worker = InpaintWorker()
    started = threading.Event()
    errors = []

    def request():
        try:
            worker.call("inpaint", {}, progress=lambda *_: started.set())
        except RuntimeError as exc:
            errors.append(str(exc))

    thread = threading.Thread(target=request, daemon=True)
    thread.start()
    try:
        assert started.wait(15)
        assert worker.pid is not None
        # This executes in the parent while the spawned child holds its own GIL.
        assert sum(range(1000)) == 499500
        assert thread.is_alive()
        start = time.monotonic()
        worker.close()
        assert time.monotonic() - start < 10
        thread.join(timeout=5)
        assert not thread.is_alive()
        assert errors == ["Inpaint worker exited unexpectedly"]
        assert worker.pid is None
        with pytest.raises(RuntimeError, match="closed"):
            worker.call("loaded")
    finally:
        worker.close()


def test_unload_does_not_start_worker():
    worker = InpaintWorker()
    assert worker.call("unload", None, start=False) is None
    assert worker.pid is None
