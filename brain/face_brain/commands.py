"""What the brain can ask a face to do. Renderer-agnostic.

These are intents, not wire messages. Each FaceOutput translates them into
whatever its renderer understands (see outputs/face_protocol_v1.py for the
current canvas face). A new renderer only needs a new FaceOutput.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Union

ExpressionName = Literal["neutral", "happy", "sad", "surprised", "angry", "sleepy", "curious"]
GestureName = Literal["nod", "shake", "tilt", "bounce", "wink", "look_around"]


@dataclass(frozen=True, slots=True)
class LookAt:
    """Look at a point in the face's own screen space.

    x -1 (viewer's left) .. 1 (viewer's right), y -1 (up) .. 1 (down).
    The face should hold this for hold_ms, then go back to idle wandering
    unless it receives another LookAt.
    """

    x: float
    y: float
    hold_ms: int = 1000


@dataclass(frozen=True, slots=True)
class ReleaseGaze:
    """Stop looking at anything in particular; idle wandering resumes."""


@dataclass(frozen=True, slots=True)
class SetExpression:
    name: ExpressionName
    intensity: float = 1.0  # 0..1


@dataclass(frozen=True, slots=True)
class Blink:
    pass


@dataclass(frozen=True, slots=True)
class Gesture:
    name: GestureName


@dataclass(frozen=True, slots=True)
class SetIdle:
    enabled: bool


@dataclass(frozen=True, slots=True)
class Reset:
    pass


Command = Union[LookAt, ReleaseGaze, SetExpression, Blink, Gesture, SetIdle, Reset]
