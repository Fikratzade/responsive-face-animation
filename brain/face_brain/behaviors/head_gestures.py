"""Answer body language: nod back, shake back, tilt back, wink back."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Sequence

from ..commands import Command, Gesture
from ..types import Percept


@dataclass
class HeadGestureConfig:
    window_s: float = 1.2  # look for a nod/shake within this much recent motion
    swing_deg: float = 7.0  # each swing must move at least this much
    min_swings: int = 2  # down-up(-down) = 2 swings
    other_axis_max_deg: float = 10.0  # a nod shouldn't also turn a lot, and vice versa
    tilt_deg: float = 14.0  # head held this far sideways...
    tilt_hold_s: float = 0.6  # ...for this long -> tilt back
    wink_closed: float = 0.55  # one eye closed at least this much
    wink_open_max: float = 0.3  # while the other stays this open
    wink_min_s: float = 0.12  # longer than a twitch
    wink_max_s: float = 0.8  # shorter than just closing one eye
    cooldown_s: float = 2.0  # quiet time after any gesture


def count_swings(values: Sequence[float], min_swing: float) -> int:
    """Count monotone legs of at least `min_swing` (zig-zag). A nod (down, up) is 2."""
    if not values:
        return 0
    legs, direction = 0, 0
    lo = hi = extreme = values[0]
    for v in values[1:]:
        if direction == 0:
            lo, hi = min(lo, v), max(hi, v)
            if v - lo >= min_swing:
                direction, legs, extreme = 1, 1, v
            elif hi - v >= min_swing:
                direction, legs, extreme = -1, 1, v
        elif direction == 1:
            if v > extreme:
                extreme = v
            elif extreme - v >= min_swing:
                direction, legs, extreme = -1, legs + 1, v
        else:
            if v < extreme:
                extreme = v
            elif v - extreme >= min_swing:
                direction, legs, extreme = 1, legs + 1, v
    return legs


class HeadGestures:
    def __init__(self, config: HeadGestureConfig | None = None):
        self.cfg = config or HeadGestureConfig()
        self._pose: deque[tuple[float, float, float]] = deque()  # (t, pitch, yaw)
        self._tilt_since: float | None = None
        self._tilt_done = False
        self._wink_since: float | None = None
        self._quiet_until = float("-inf")

    def update(self, percept: Percept) -> Sequence[Command]:
        t = percept.timestamp
        face = percept.primary_face
        if face is None:
            self._pose.clear()
            self._tilt_since = self._wink_since = None
            return []
        c = self.cfg
        out: list[Command] = []

        if face.pitch is not None and face.yaw is not None:
            self._pose.append((t, face.pitch, face.yaw))
            while self._pose and t - self._pose[0][0] > c.window_s:
                self._pose.popleft()
            out += self._nod_or_shake(t)
            out += self._tilt(t, face.roll)
        out += self._wink(t, face.blendshapes)
        if out:
            self._quiet_until = t + c.cooldown_s
            self._pose.clear()
        return out[:1]

    def shutdown(self) -> Sequence[Command]:
        return []

    def _ready(self, t: float) -> bool:
        return t >= self._quiet_until

    def _nod_or_shake(self, t: float) -> list[Command]:
        if not self._ready(t) or len(self._pose) < 6:
            return []
        c = self.cfg
        pitches = [p for _, p, _ in self._pose]
        yaws = [y for _, _, y in self._pose]
        pitch_range, yaw_range = max(pitches) - min(pitches), max(yaws) - min(yaws)
        if (count_swings(pitches, c.swing_deg) >= c.min_swings
                and yaw_range <= max(c.other_axis_max_deg, pitch_range * 0.5)):
            return [Gesture("nod")]
        if (count_swings(yaws, c.swing_deg) >= c.min_swings
                and pitch_range <= max(c.other_axis_max_deg, yaw_range * 0.5)):
            return [Gesture("shake")]
        return []

    def _tilt(self, t: float, roll: float | None) -> list[Command]:
        c = self.cfg
        if roll is None or abs(roll) < c.tilt_deg:
            self._tilt_since, self._tilt_done = None, False
            return []
        self._tilt_since = self._tilt_since or t
        if not self._tilt_done and self._ready(t) and t - self._tilt_since >= c.tilt_hold_s:
            self._tilt_done = True  # once per tilt; straighten up to re-arm
            return [Gesture("tilt")]
        return []

    def _wink(self, t: float, b) -> list[Command]:
        c = self.cfg
        left, right = b.get("eyeBlinkLeft", 0.0), b.get("eyeBlinkRight", 0.0)
        winking = (max(left, right) >= c.wink_closed and min(left, right) <= c.wink_open_max)
        if winking:
            self._wink_since = self._wink_since or t
            return []
        if self._wink_since is None:
            return []
        held = t - self._wink_since
        self._wink_since = None
        if self._ready(t) and c.wink_min_s <= held <= c.wink_max_s:
            return [Gesture("wink")]
        return []
