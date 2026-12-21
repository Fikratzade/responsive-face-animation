"""React to the person's emotion: read it from their face, answer with an expression.

Pipeline per frame:  blendshapes -> baseline-corrected -> emotion scores (smoothed)
-> one current emotion (hysteresis + hold times) -> a Reaction from the personality
-> SetExpression (+ sometimes a Gesture).
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Sequence

from ..commands import Command, ExpressionName, Gesture, GestureName, SetExpression
from ..emotions import EMOTIONS, Baseline, emotion_scores
from ..filters import OneEuroFilter, clamp
from ..types import Percept


@dataclass(frozen=True)
class Reaction:
    """One way the robot can answer an emotion."""

    expression: ExpressionName
    gain: float = 1.0  # multiplies the intensity derived from the person's score
    gesture: GestureName | None = None  # optional one-shot gesture on top
    weight: float = 1.0  # relative chance when several reactions are listed


# MIRROR copies you, exactly.
MIRROR: dict[str, list[Reaction]] = {
    "happy": [Reaction("happy")],
    "surprised": [Reaction("surprised")],
    "sad": [Reaction("sad")],
    "angry": [Reaction("angry", 0.8)],
    "sleepy": [Reaction("sleepy")],
    "curious": [Reaction("curious")],
}

# PLAYFUL (default): a cute, friendly robot. It mirrors you most of the time and
# sometimes answers in a fun way. It never gets angry back.
PLAYFUL: dict[str, list[Reaction]] = {
    "happy": [Reaction("happy", weight=3),
              Reaction("happy", gesture="bounce"),
              Reaction("happy", gesture="wink")],
    "surprised": [Reaction("surprised", weight=3),
                  Reaction("surprised", gesture="bounce"),
                  Reaction("curious", gesture="look_around")],
    "sad": [Reaction("sad", 0.7, weight=2),  # sympathetic, softer than you
            Reaction("sad", 0.6, gesture="tilt")],
    "angry": [Reaction("sad", 0.6, weight=2),  # a little worried instead of angry back
              Reaction("surprised", 0.6, gesture="shake")],
    "sleepy": [Reaction("sleepy", weight=2),
               Reaction("sleepy", gesture="nod")],
    "curious": [Reaction("curious", weight=2),
                Reaction("curious", gesture="tilt")],
}

POLICIES = {"playful": PLAYFUL, "mirror": MIRROR}


@dataclass
class EmotionConfig:
    # Score to enter / leave each emotion (hysteresis: no flicker in between).
    on: dict[str, float] = field(default_factory=lambda: {
        "happy": 0.45, "surprised": 0.45, "sad": 0.35, "angry": 0.4, "sleepy": 0.5, "curious": 0.4})
    off: dict[str, float] = field(default_factory=lambda: {
        "happy": 0.25, "surprised": 0.25, "sad": 0.2, "angry": 0.22, "sleepy": 0.3, "curious": 0.22})
    # How long a score must stay above `on` before the robot reacts. Long for sleepy,
    # so a blink or a quick word isn't a yawn.
    hold_s: dict[str, float] = field(default_factory=lambda: {
        "happy": 0.15, "surprised": 0.1, "sad": 0.5, "angry": 0.4, "sleepy": 0.8, "curious": 0.4})
    switch_margin: float = 0.15  # another emotion must beat the current one by this much
    min_switch_s: float = 0.4  # minimum time between expression changes
    min_intensity: float = 0.5
    intensity_step: float = 0.15
    intensity_rate_s: float = 0.3
    lost_after_s: float = 1.0
    forget_after_s: float = 10.0  # no face this long: maybe a new person, relearn their resting face
    policy: dict[str, list[Reaction]] = field(default_factory=lambda: dict(PLAYFUL))
    min_cutoff: float = 2.0
    beta: float = 0.3


class EmotionResponse:
    def __init__(self, config: EmotionConfig | None = None, rng: random.Random | None = None):
        self.cfg = config or EmotionConfig()
        self.rng = rng or random.Random()
        self.reaction: Reaction | None = None
        self.baseline = Baseline()
        self._filters = {e: OneEuroFilter(self.cfg.min_cutoff, self.cfg.beta) for e in EMOTIONS}
        self.scores: dict[str, float] = {e: 0.0 for e in EMOTIONS}  # smoothed, for display
        self.current: str | None = None  # the emotion the robot is responding to
        self._above_since: dict[str, float] = {}
        self._last_switch = float("-inf")
        self._last_intensity = 0.0
        self._last_intensity_t = float("-inf")
        self._last_seen: float | None = None

    # -- Behavior ---------------------------------------------------------

    def update(self, percept: Percept) -> Sequence[Command]:
        t = percept.timestamp
        c = self.cfg
        face = percept.primary_face
        if face is None:
            if self._last_seen is not None and t - self._last_seen >= c.forget_after_s:
                self.baseline.reset()
                self._last_seen = None
            if self.current is not None and self._last_seen is not None \
                    and t - self._last_seen >= c.lost_after_s:
                return self._switch(None, t)
            return []

        dt = 0.0 if self._last_seen is None else t - self._last_seen
        self._last_seen = t
        raw = emotion_scores(self.baseline.correct(face.blendshapes))
        # Learn the resting face only while it looks calm, so expressions never become "normal".
        if self.baseline.warming_up or (self.current is None
                                        and all(raw[e] < c.off[e] for e in EMOTIONS)):
            self.baseline.learn(face.blendshapes, dt)
        for e in EMOTIONS:
            self.scores[e] = self._filters[e](raw[e], t)
            if self.scores[e] >= c.on[e]:
                self._above_since.setdefault(e, t)
            else:
                self._above_since.pop(e, None)

        ready = [e for e, since in self._above_since.items() if t - since >= c.hold_s[e]]
        best = max(ready, key=lambda e: self.scores[e], default=None)
        can_switch = t - self._last_switch >= c.min_switch_s
        cur = self.current

        if cur is None:
            if best is not None and can_switch:
                return self._switch(best, t)
            return []
        if self.scores[cur] <= c.off[cur] and can_switch:
            return self._switch(best, t)  # best may be None: back to neutral
        if (best is not None and best != cur and can_switch
                and self.scores[best] >= self.scores[cur] + c.switch_margin):
            return self._switch(best, t)
        return self._maybe_update_intensity(t)

    def shutdown(self) -> Sequence[Command]:
        return [SetExpression("neutral")] if self.current is not None else []

    # -- internals --------------------------------------------------------

    def _intensity(self, emotion: str) -> float:
        c = self.cfg
        lo, full = c.off[emotion], 0.9
        k = clamp((self.scores[emotion] - lo) / (full - lo), 0.0, 1.0)
        gain = self.reaction.gain if self.reaction else 1.0
        return round(clamp((c.min_intensity + (1.0 - c.min_intensity) * k) * gain, 0.0, 1.0), 2)

    def _switch(self, emotion: str | None, t: float) -> Sequence[Command]:
        self.current = emotion
        self._last_switch = t
        if emotion is None or emotion not in self.cfg.policy:
            self.current = None
            self.reaction = None
            return [SetExpression("neutral")]
        options = self.cfg.policy[emotion]
        self.reaction = self.rng.choices(options, weights=[r.weight for r in options])[0]
        self._last_intensity, self._last_intensity_t = self._intensity(emotion), t
        out: list[Command] = [SetExpression(self.reaction.expression, self._last_intensity)]
        if self.reaction.gesture:
            out.append(Gesture(self.reaction.gesture))
        return out

    def _maybe_update_intensity(self, t: float) -> Sequence[Command]:
        c = self.cfg
        intensity = self._intensity(self.current)
        if (abs(intensity - self._last_intensity) >= c.intensity_step
                and t - self._last_intensity_t >= c.intensity_rate_s):
            self._last_intensity, self._last_intensity_t = intensity, t
            return [SetExpression(self.reaction.expression, intensity)]
        return []
