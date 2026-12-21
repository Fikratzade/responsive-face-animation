"""Webcam via OpenCV. Works on Windows, Linux (incl. Raspberry Pi with a USB cam) and macOS."""

from __future__ import annotations

import logging
import sys
import time

import cv2

from ..types import Frame

log = logging.getLogger(__name__)

BACKENDS = {"any": cv2.CAP_ANY, "msmf": cv2.CAP_MSMF, "dshow": cv2.CAP_DSHOW, "v4l2": cv2.CAP_V4L2}
# Media Foundation on Windows. DirectShow without MJPG gave black frames at 1 fps on
# the ASUS FHD webcam, because it negotiates an uncompressed format the camera can
# only deliver very slowly. We still request MJPG below, which fixes DShow too.
_DEFAULT_BACKEND = cv2.CAP_MSMF if sys.platform == "win32" else cv2.CAP_ANY


class OpenCVCamera:
    def __init__(self, index: int = 0, width: int = 640, height: int = 480, fps: int = 30,
                 backend: int = _DEFAULT_BACKEND):
        self.index = index
        self.width = width
        self.height = height
        self.fps = fps
        self.backend = backend
        self._cap: cv2.VideoCapture | None = None
        self._dark_since: float | None = None
        self._warned_dark = False

    def open(self) -> None:
        cap = cv2.VideoCapture(self.index, self.backend)
        if not cap.isOpened():
            raise RuntimeError(f"cannot open camera {self.index} (try --list-cameras)")
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))  # compressed: full frame rate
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
        self._check_dark(frame)
        # Some drivers ignore the requested size; downscale so detection stays cheap.
        h, w = frame.shape[:2]
        if w > self.width:
            frame = cv2.resize(frame, (self.width, int(h * self.width / w)), interpolation=cv2.INTER_AREA)
        return frame

    def _check_dark(self, frame: Frame) -> None:
        """Warn once if the camera keeps delivering (nearly) black frames."""
        now = time.monotonic()
        if frame[::16, ::16].mean() > 3:
            self._dark_since = None
            return
        self._dark_since = self._dark_since or now
        if not self._warned_dark and now - self._dark_since > 3:
            self._warned_dark = True
            log.warning("camera %d delivers black frames: try another --camera or --backend", self.index)

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


def list_cameras(max_index: int = 6, backend: int = _DEFAULT_BACKEND) -> list[tuple[int, int, int, float]]:
    """Probe camera indices. Returns (index, width, height, mean brightness) for each that delivers a frame."""
    found = []
    for i in range(max_index):
        cap = cv2.VideoCapture(i, backend)
        if cap.isOpened():
            ok, frame = cap.read()
            if ok:
                found.append((i, frame.shape[1], frame.shape[0], round(float(frame.mean()), 1)))
        cap.release()
    return found
