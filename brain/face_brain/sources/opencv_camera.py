"""Webcam via OpenCV. Works on Windows, Linux (incl. Raspberry Pi with a USB cam) and macOS."""

from __future__ import annotations

import logging
import sys

import cv2

from ..types import Frame

log = logging.getLogger(__name__)

# DirectShow opens much faster than the default Media Foundation backend on Windows.
_DEFAULT_BACKEND = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY


class OpenCVCamera:
    def __init__(self, index: int = 0, width: int = 640, height: int = 480, fps: int = 30,
                 backend: int = _DEFAULT_BACKEND):
        self.index = index
        self.width = width
        self.height = height
        self.fps = fps
        self.backend = backend
        self._cap: cv2.VideoCapture | None = None

    def open(self) -> None:
        cap = cv2.VideoCapture(self.index, self.backend)
        if not cap.isOpened():
            raise RuntimeError(f"cannot open camera {self.index} (try --list-cameras)")
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
        cap.set(cv2.CAP_PROP_FPS, self.fps)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # always the newest frame, lower latency
        self._cap = cap
        log.info("camera %d open at %dx%d", self.index,
                 int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)))

    def read(self) -> Frame | None:
        if self._cap is None:
            return None
        ok, frame = self._cap.read()
        if not ok:
            return None
        # Some drivers ignore the requested size; downscale so detection stays cheap.
        h, w = frame.shape[:2]
        if w > self.width:
            frame = cv2.resize(frame, (self.width, int(h * self.width / w)), interpolation=cv2.INTER_AREA)
        return frame

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


def list_cameras(max_index: int = 6) -> list[tuple[int, int, int]]:
    """Probe camera indices. Returns (index, width, height) for each that delivers a frame."""
    found = []
    for i in range(max_index):
        cap = cv2.VideoCapture(i, _DEFAULT_BACKEND)
        if cap.isOpened():
            ok, frame = cap.read()
            if ok:
                found.append((i, frame.shape[1], frame.shape[0]))
        cap.release()
    return found
