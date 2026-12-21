"""A camera you can switch while running, that also rescues itself from a dead feed.

Why: plugging in a monitor, closing the laptop lid, or starting another app
(Teams, Camo, ...) can leave the chosen camera black or frozen, and device
indices can change. This source:

* lets you pick the camera index and capture backend at runtime (keys in the
  preview window, see app.py), and remembers the last working choice;
* when the feed is black or delivers nothing for `fallback_after_s`, it moves
  to the next camera/backend on its own, and keeps cycling until one works.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Callable

from ..types import Frame
from .opencv_camera import BACKEND_NAMES, BACKENDS, OpenCVCamera, is_black

log = logging.getLogger(__name__)


@dataclass
class CameraChoice:
    index: int
    backend: str  # key of BACKENDS

    def __str__(self) -> str:
        return f"camera {self.index} ({self.backend})"


class SelectableCamera:
    def __init__(self, choice: CameraChoice, width: int = 640, height: int = 480,
                 max_index: int = 4, backends: tuple[str, ...] = BACKEND_NAMES,
                 fallback_after_s: float = 3.0, auto_fallback: bool = True,
                 on_change: Callable[[CameraChoice], None] | None = None):
        self.choice = choice
        self.width, self.height = width, height
        self.max_index = max_index
        self.backends = backends
        self.fallback_after_s = fallback_after_s
        self.auto_fallback = auto_fallback
        self.on_change = on_change  # e.g. save the choice once it delivers real frames
        self.status = "starting"
        self._cam: OpenCVCamera | None = None
        self._bad_since: float | None = None
        self._confirmed = False

    # -- FrameSource --------------------------------------------------------

    def open(self) -> None:
        if not self._open(self.choice):
            self._fallback()

    def read(self) -> Frame | None:
        frame = self._cam.read() if self._cam is not None else None
        now = time.monotonic()
        if frame is not None and not is_black(frame):
            self._bad_since = None
            self.status = "ok"
            if not self._confirmed:
                self._confirmed = True
                if self.on_change:
                    self.on_change(self.choice)
            return frame

        self._bad_since = self._bad_since or now
        self.status = "no frames" if frame is None else "black image"
        if self.auto_fallback and now - self._bad_since >= self.fallback_after_s:
            log.warning("%s: %s for %.0f s, trying the next camera",
                        self.choice, self.status, self.fallback_after_s)
            self._fallback()
        return frame  # black frames still go through, so the preview shows what's happening

    def close(self) -> None:
        if self._cam is not None:
            self._cam.close()
            self._cam = None

    # -- manual control ------------------------------------------------------

    def select(self, index: int | None = None, backend: str | None = None) -> bool:
        choice = CameraChoice(self.choice.index if index is None else index,
                              self.choice.backend if backend is None else backend)
        return self._open(choice)

    def next_camera(self) -> None:
        start = self.choice.index
        for step in range(1, self.max_index + 1):
            if self.select(index=(start + step) % self.max_index):
                return

    def next_backend(self) -> None:
        backend = self.choice.backend
        i = self.backends.index(backend) if backend in self.backends else -1
        for step in range(1, len(self.backends) + 1):
            if self.select(backend=self.backends[(i + step) % len(self.backends)]):
                return

    # -- internals -----------------------------------------------------------

    def _open(self, choice: CameraChoice) -> bool:
        self.close()
        cam = OpenCVCamera(choice.index, self.width, self.height, backend=BACKENDS[choice.backend])
        try:
            cam.open()
        except RuntimeError:
            log.info("%s: cannot open", choice)
            self.status = "cannot open"
            # Keep the choice so the overlay shows what was tried.
            self.choice = choice
            self._bad_since = time.monotonic()
            return False
        self._cam, self.choice = cam, choice
        self._bad_since, self._confirmed = None, False
        self.status = "opening"
        log.info("using %s", choice)
        return True

    def _fallback(self) -> None:
        """Try every other (index, backend) once, in order, starting after the current one."""
        combos = [CameraChoice(i, b) for b in self.backends for i in range(self.max_index)]
        current = (self.choice.index, self.choice.backend)
        start = next((k for k, c in enumerate(combos) if (c.index, c.backend) == current), -1)
        for step in range(1, len(combos) + 1):
            if self._open(combos[(start + step) % len(combos)]):
                return
        log.error("no camera could be opened; retrying in %.0f s", self.fallback_after_s)
