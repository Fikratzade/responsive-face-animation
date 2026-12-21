"""Drive the canvas face (face-renderer/) through its WebSocket relay.

Runs the connection on a background thread so the camera loop never waits
on the network. Reconnects forever with backoff. While disconnected, gaze
updates are dropped (they would be stale); the latest expression is resent
after every (re)connect so the face shows the current state.
"""

from __future__ import annotations

import json
import logging
import queue
import threading
from typing import Sequence

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import ClientConnection, connect

from ..commands import Command, SetExpression
from .face_protocol_v1 import to_message

log = logging.getLogger(__name__)

DEFAULT_URL = "ws://localhost:5173/ws"


class WebSocketFaceOutput:
    def __init__(self, url: str = DEFAULT_URL, max_backoff_s: float = 5.0):
        self.url = url
        self.max_backoff_s = max_backoff_s
        self._queue: queue.Queue[Command] = queue.Queue(maxsize=256)
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="ws-face", daemon=True)
        self._last_expression: SetExpression | None = None
        self.connected = False

    def start(self) -> None:
        self._thread.start()

    def send(self, commands: Sequence[Command]) -> None:
        for c in commands:
            if isinstance(c, SetExpression):
                self._last_expression = c
            if not self.connected:
                continue
            try:
                self._queue.put_nowait(c)
            except queue.Full:
                log.warning("face output queue full, dropping %r", c)

    def close(self, timeout: float = 2.0) -> None:
        # Let queued shutdown commands go out, then stop.
        deadline_wait = threading.Event()
        for _ in range(int(timeout / 0.05)):
            if self._queue.empty() or not self.connected:
                break
            deadline_wait.wait(0.05)
        self._stop.set()
        self._thread.join(timeout)

    # -- background thread -------------------------------------------------

    def _run(self) -> None:
        backoff = 0.5
        while not self._stop.is_set():
            try:
                with connect(self.url, open_timeout=2, close_timeout=1) as ws:
                    log.info("connected to face at %s", self.url)
                    backoff = 0.5
                    self._drain_queue()  # anything queued before was for an old connection
                    self.connected = True
                    if self._last_expression is not None:
                        ws.send(json.dumps(to_message(self._last_expression)))
                    self._pump(ws)
            except (OSError, TimeoutError, ConnectionClosed) as e:
                if self.connected:
                    log.warning("lost face connection: %s", e)
                else:
                    log.debug("face not reachable at %s: %s", self.url, e)
            except Exception:
                log.exception("face output error")
            finally:
                if self.connected:
                    self.connected = False
            self._stop.wait(backoff)
            backoff = min(backoff * 2, self.max_backoff_s)

    def _pump(self, ws: ClientConnection) -> None:
        while not self._stop.is_set():
            try:
                cmd = self._queue.get(timeout=0.1)
                ws.send(json.dumps(to_message(cmd)))
            except queue.Empty:
                pass
            # The relay forwards other clients' messages to us too (test panel,
            # face_send.py). Read and ignore them so the incoming buffer never
            # fills up and keepalive pings keep working.
            try:
                while True:
                    ws.recv(timeout=0)
            except TimeoutError:
                pass

    def _drain_queue(self) -> None:
        try:
            while True:
                self._queue.get_nowait()
        except queue.Empty:
            pass
