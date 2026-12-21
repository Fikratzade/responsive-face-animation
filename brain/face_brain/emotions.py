"""Read a person's emotional expression from face blendshapes. Pure, no dependencies.

MediaPipe (like Apple ARKit) gives 52 blendshape coefficients 0..1, e.g. how much
each mouth corner smiles or each brow is lowered. Each emotion here is a small,
readable weighted formula over those, after subtracting the person's own
resting face (see Baseline). Scores are 0..1. They are heuristics from the
Facial Action Coding System, not a trained classifier: easy to read and tune.
"""

from __future__ import annotations

from typing import Mapping

EMOTIONS = ("happy", "surprised", "sad", "angry", "sleepy", "curious")


def _avg(b: Mapping[str, float], *names: str) -> float:
    return sum(b.get(n, 0.0) for n in names) / len(names)


def _clip(v: float) -> float:
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def emotion_scores(b: Mapping[str, float]) -> dict[str, float]:
    """Emotion scores 0..1 from (baseline-corrected) blendshapes."""
    smile = _avg(b, "mouthSmileLeft", "mouthSmileRight")
    frown = _avg(b, "mouthFrownLeft", "mouthFrownRight")
    brow_inner_up = b.get("browInnerUp", 0.0)
    brow_outer_up = _avg(b, "browOuterUpLeft", "browOuterUpRight")
    brow_down = _avg(b, "browDownLeft", "browDownRight")
    eye_wide = _avg(b, "eyeWideLeft", "eyeWideRight")
    eye_closed = _avg(b, "eyeBlinkLeft", "eyeBlinkRight")
    eye_squint = _avg(b, "eyeSquintLeft", "eyeSquintRight")
    jaw_open = b.get("jawOpen", 0.0)
    sneer = _avg(b, "noseSneerLeft", "noseSneerRight")
    press = _avg(b, "mouthPressLeft", "mouthPressRight")
    brow_raise = (brow_inner_up + brow_outer_up) / 2
    one_brow = abs(b.get("browOuterUpLeft", 0.0) - b.get("browOuterUpRight", 0.0))

    return {
        # AU6+AU12: cheeks up, lip corners pulled.
        "happy": _clip(smile * 1.2),
        # AU1+AU2+AU5(+AU26): brows up, eyes wide, often jaw drops. Not while smiling.
        "surprised": _clip((brow_raise * 0.6 + max(eye_wide, jaw_open * 0.8) * 0.5) * 1.3
                           - smile * 0.5),
        # AU1+AU15: inner brows up (not the outer ones), lip corners down.
        "sad": _clip(frown * 0.9 + max(0.0, brow_inner_up - brow_outer_up) * 0.6 - smile),
        # AU4+AU9/AU24: brows lowered and pulled together, nose wrinkled or lips pressed.
        "angry": _clip(brow_down * 0.9 + sneer * 0.4 + press * 0.3 - smile),
        # Yawn: mouth wide open with eyes squeezed or closed; or eyes heavy.
        "sleepy": _clip(min(jaw_open * 1.2, max(eye_closed, eye_squint) * 1.4)
                        + max(0.0, eye_closed - 0.55) * 1.5),
        # One eyebrow raised: the classic "hm?" look.
        "curious": _clip(one_brow * 1.6 - brow_down * 0.5),
    }


class Baseline:
    """Learns the person's resting face, so a naturally low brow isn't read as anger.

    Every blendshape has a slowly adapting resting value. During the first
    warmup_s seconds it learns fast from whatever it sees; after that slowly
    (tau_s), and only while the face looks calm (the caller decides).
    corrected = (raw - rest) / (1 - rest).
    """

    def __init__(self, tau_s: float = 20.0, warmup_s: float = 2.0):
        self.tau_s = tau_s
        self.warmup_s = warmup_s
        self.rest: dict[str, float] = {}
        self._learned_s = 0.0

    def reset(self) -> None:
        self.rest.clear()
        self._learned_s = 0.0

    def learn(self, b: Mapping[str, float], dt: float) -> None:
        if dt <= 0:
            return
        warming = self.warming_up
        self._learned_s += dt
        k = min(1.0, dt / (self.warmup_s / 4 if warming else self.tau_s))
        for name, v in b.items():
            r = self.rest.get(name, 0.0)
            # After warm-up, rest values move down fast and up slowly, so a held
            # expression doesn't become "rest".
            up = k if warming else k * 0.3
            self.rest[name] = r + (k if v < r else up) * (v - r)

    @property
    def warming_up(self) -> bool:
        """The first seconds with a face: assume a resting face and learn it fast."""
        return self._learned_s < self.warmup_s

    def correct(self, b: Mapping[str, float]) -> dict[str, float]:
        out = {}
        for name, v in b.items():
            r = min(self.rest.get(name, 0.0), 0.9)
            out[name] = _clip((v - r) / (1.0 - r))
        return out
