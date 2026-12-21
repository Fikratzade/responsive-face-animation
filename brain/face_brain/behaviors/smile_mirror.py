"""Smile back: when the person smiles, the face looks happy, about as much as they do."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from ..commands import Command, SetExpression
from ..filters import OneEuroFilter, clamp
from ..types import Percept


@dataclass
class SmileMirrorConfig:
    on_threshold: float = 0.45  # smoothed smile score to start smiling back
    off_threshold: float = 0.25  # ...and to stop (hysteresis: no flicker in between)
    min_switch_s: float = 0.4  # minimum time between smile on/off switches
    min_intensity: float = 0.5  # face intensity at a slight smile
    full_score: float = 0.85  # person's score that maps to full intensity
    intensity_step: float = 0.15  # resend intensity only when it changes this much
    intensity_rate_s: float = 0.3  # ...and at most this often
    lost_after_s: float = 1.0  # no face for this long -> stop smiling back
    min_cutoff: float = 2.0
    beta: float = 0.3


def smile_score(blendshapes) -> float:
    """Average of MediaPipe/ARKit mouthSmileLeft and mouthSmileRight (0..1)."""
    return (float(blendshapes.get("mouthSmileLeft", 0.0))
            + float(blendshapes.get("mouthSmileRight", 0.0))) / 2.0


class SmileMirror:
    def __init__(self, config: SmileMirrorConfig | None = None):
        self.cfg = config or SmileMirrorConfig()
        self._filter = OneEuroFilter(self.cfg.min_cutoff, self.cfg.beta)
        self.smiling = False
        self.score = 0.0  # smoothed, for debug display
        self._last_switch = float("-inf")
        self._last_intensity = 0.0
        self._last_intensity_t = float("-inf")
        self._last_seen = float("-inf")

    def _intensity(self, score: float) -> float:
        c = self.cfg
        k = clamp((score - c.off_threshold) / (c.full_score - c.off_threshold), 0.0, 1.0)
        return round(c.min_intensity + (1.0 - c.min_intensity) * k, 2)

    def update(self, percept: Percept) -> Sequence[Command]:
        t = percept.timestamp
        face = percept.primary_face
        c = self.cfg

        if face is None:
            if self.smiling and t - self._last_seen >= c.lost_after_s:
                return self._set(False, t)
            return []

        self._last_seen = t
        self.score = self._filter(smile_score(face.blendshapes), t)
        can_switch = t - self._last_switch >= c.min_switch_s

        if not self.smiling and self.score >= c.on_threshold and can_switch:
            return self._set(True, t)
        if self.smiling and self.score <= c.off_threshold and can_switch:
            return self._set(False, t)
        if self.smiling:
            intensity = self._intensity(self.score)
            if (abs(intensity - self._last_intensity) >= c.intensity_step
                    and t - self._last_intensity_t >= c.intensity_rate_s):
                self._last_intensity, self._last_intensity_t = intensity, t
                return [SetExpression("happy", intensity)]
        return []

    def shutdown(self) -> Sequence[Command]:
        return self._set(False, 0.0) if self.smiling else []

    def _set(self, smiling: bool, t: float) -> Sequence[Command]:
        self.smiling = smiling
        self._last_switch = t
        if not smiling:
            self._filter.reset()
            return [SetExpression("neutral")]
        intensity = self._intensity(self.score)
        self._last_intensity, self._last_intensity_t = intensity, t
        return [SetExpression("happy", intensity)]
