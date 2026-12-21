"""Look at the person: map the face position in the camera to the robot's gaze."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from ..commands import Command, LookAt, ReleaseGaze
from ..filters import OneEuroFilter, clamp
from ..types import Percept


@dataclass
class GazeFollowConfig:
    # The camera sees you unmirrored: when you step to your right you move to the
    # image's left, but the robot must look to its viewer's right. Keep True for a
    # camera facing the person; set False for a mirrored camera feed.
    mirror: bool = True
    gain_x: float = 1.3  # >1 lets eyes reach the edge before you leave the picture
    gain_y: float = 1.3
    offset_x: float = 0.0  # added after gain, in gaze units (-1..1)
    offset_y: float = 0.0  # e.g. negative if the camera sits below the screen
    rate_hz: float = 15.0  # max LookAt messages per second
    dead_zone: float = 0.02  # ignore changes smaller than this (gaze units)
    hold_ms: int = 1000  # how long the face holds a LookAt by itself
    lost_after_s: float = 0.8  # no face for this long -> release gaze to idle
    min_cutoff: float = 1.2  # One Euro filter: smoothing when still
    beta: float = 0.8  # One Euro filter: responsiveness when moving


class GazeFollow:
    def __init__(self, config: GazeFollowConfig | None = None):
        self.cfg = config or GazeFollowConfig()
        self._fx = OneEuroFilter(self.cfg.min_cutoff, self.cfg.beta)
        self._fy = OneEuroFilter(self.cfg.min_cutoff, self.cfg.beta)
        self._tracking = False
        self._last_seen = 0.0
        self._last_sent_t = float("-inf")
        self._last_sent: tuple[float, float] | None = None
        self.current: tuple[float, float] | None = None  # for debug display

    def target_for(self, center_x: float, center_y: float) -> tuple[float, float]:
        """Raw camera position (0..1) to gaze space (-1..1), before smoothing."""
        c = self.cfg
        x = (center_x * 2.0 - 1.0) * (-1.0 if c.mirror else 1.0) * c.gain_x + c.offset_x
        y = (center_y * 2.0 - 1.0) * c.gain_y + c.offset_y
        return clamp(x), clamp(y)

    def update(self, percept: Percept) -> Sequence[Command]:
        t = percept.timestamp
        face = percept.primary_face
        if face is None:
            if self._tracking and t - self._last_seen >= self.cfg.lost_after_s:
                self._stop_tracking()
                return [ReleaseGaze()]
            return []

        self._last_seen = t
        self._tracking = True
        tx, ty = self.target_for(face.center_x, face.center_y)
        x, y = clamp(self._fx(tx, t)), clamp(self._fy(ty, t))
        self.current = (x, y)

        if t - self._last_sent_t < 1.0 / self.cfg.rate_hz:
            return []
        moved = (self._last_sent is None
                 or max(abs(x - self._last_sent[0]), abs(y - self._last_sent[1])) >= self.cfg.dead_zone)
        # Refresh before the face's hold runs out, even if nothing moved.
        stale = t - self._last_sent_t >= self.cfg.hold_ms / 1000.0 * 0.5
        if not (moved or stale):
            return []
        self._last_sent_t = t
        self._last_sent = (x, y)
        return [LookAt(round(x, 3), round(y, 3), self.cfg.hold_ms)]

    def shutdown(self) -> Sequence[Command]:
        was_tracking = self._tracking
        self._stop_tracking()
        return [ReleaseGaze()] if was_tracking else []

    def _stop_tracking(self) -> None:
        self._tracking = False
        self._last_sent = None
        self._last_sent_t = float("-inf")
        self.current = None
        self._fx.reset()
        self._fy.reset()
