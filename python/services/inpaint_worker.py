"""Persistent spawn-safe inpainting process and its serialized command channel."""
from __future__ import annotations

import atexit
import multiprocessing
from multiprocessing.connection import wait
import os
import threading
from typing import Callable


def _watch_parent(connection, worker_pid):
    parent = multiprocessing.parent_process()
    ready = wait([parent.sentinel, connection])
    if parent.sentinel in ready:
        try:
            os.kill(worker_pid, 15)
        except OSError:
            pass
    connection.close()


def _serve(connection):
    from services import inpaint

    while True:
        try:
            command, payload = connection.recv()
        except (EOFError, OSError):
            break
        try:
            if command == "stop":
                break
            if command == "inpaint":
                ep = payload.pop("ep", None)
                if ep is None:
                    os.environ.pop("LUMINA_EP", None)
                else:
                    os.environ["LUMINA_EP"] = ep
                def progress(current, total):
                    connection.send(("progress", (current, total)))
                result = inpaint.inpaint_boxes(**payload, on_progress=progress)
            elif command == "unload":
                if payload is None:
                    inpaint.unload_models()
                else:
                    inpaint.MODELS[payload].unload()
                result = None
            elif command == "loaded":
                result = [name for name, model in inpaint.MODELS.items()
                          if getattr(model, "_session", None) is not None]
            else:
                raise ValueError("Unknown inpaint worker command")
            connection.send(("result", result))
        except Exception as exc:
            connection.send(("error", str(exc)))
    connection.close()


class InpaintWorker:
    def __init__(self):
        self._lock = threading.RLock()
        self._state_lock = threading.Lock()
        self._closed = False
        self._process = None
        self._connection = None
        self._watcher = None
        self._watch_connection = None

    @property
    def lock(self):
        return self._lock

    @property
    def pid(self):
        process = self._process
        return process.pid if process is not None and process.is_alive() else None

    def _start(self):
        context = multiprocessing.get_context("spawn")
        parent, child = context.Pipe()
        process = context.Process(target=_serve, args=(child,), daemon=True)
        try:
            process.start()
        except BaseException:
            parent.close()
            child.close()
            raise
        child.close()
        watch_parent, watch_child = context.Pipe()
        watcher = context.Process(target=_watch_parent, args=(watch_child, process.pid), daemon=True)
        try:
            watcher.start()
        except BaseException:
            process.terminate()
            process.join()
            parent.close()
            watch_parent.close()
            watch_child.close()
            raise
        watch_child.close()
        self._process, self._connection = process, parent
        self._watcher, self._watch_connection = watcher, watch_parent

    def call(self, command, payload=None, progress: Callable | None = None, start=True):
        with self._lock:
            with self._state_lock:
                if self._closed:
                    raise RuntimeError("Inpaint worker is closed")
                if not self.pid:
                    self._discard()
                    if not start:
                        return [] if command == "loaded" else None
                    self._start()
                connection = self._connection
            try:
                connection.send((command, payload))
                while True:
                    kind, value = connection.recv()
                    if kind == "progress":
                        if progress:
                            progress(*value)
                    elif kind == "error":
                        raise RuntimeError(value)
                    else:
                        return value
            except (EOFError, OSError) as exc:
                self._reset_after_error()
                raise RuntimeError("Inpaint worker exited unexpectedly") from exc
            except BaseException:
                # A callback failure leaves unread replies on the channel.
                self._reset_after_error()
                raise
            finally:
                with self._state_lock:
                    if self._closed and self._connection is connection:
                        connection.close()
                        self._connection = None

    def _reset_after_error(self):
        with self._state_lock:
            if not self._closed:
                if self.pid:
                    self._process.terminate()
                    self._process.join(timeout=2)
                self._discard()

    def _discard(self, close_connection=True):
        if self._watch_connection is not None:
            self._watch_connection.close()
            self._watch_connection = None
        if self._watcher is not None:
            self._watcher.join(timeout=2)
            if self._watcher.is_alive():
                self._watcher.terminate()
                self._watcher.join(timeout=2)
            if not self._watcher.is_alive():
                self._watcher.close()
            self._watcher = None
        if close_connection and self._connection is not None:
            self._connection.close()
            self._connection = None
        if self._process is not None:
            self._process.join(timeout=0)
            if not self._process.is_alive():
                self._process.close()
        self._process = None

    def close(self):
        with self._state_lock:
            if self._closed:
                return
            self._closed = True
            if self.pid:
                self._process.terminate()
                self._process.join(timeout=2)
                if self._process.is_alive():
                    self._process.kill()
                    self._process.join(timeout=2)
            self._discard(close_connection=False)
            if self._lock.acquire(blocking=False):
                try:
                    if self._connection is not None:
                        self._connection.close()
                        self._connection = None
                finally:
                    self._lock.release()


worker = InpaintWorker()
atexit.register(worker.close)
