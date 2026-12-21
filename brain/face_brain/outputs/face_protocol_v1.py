"""Translate brain Commands to the canvas face's JSON protocol v1.

The protocol is defined in face-renderer/src/protocol.ts and documented in
face-renderer/README.md. This is the only file that knows it.
"""

from __future__ import annotations

from ..commands import (Blink, Command, Gesture, LookAt, ReleaseGaze, Reset, SetExpression,
                        SetIdle)


def to_message(cmd: Command) -> dict:
    match cmd:
        case LookAt(x=x, y=y, hold_ms=hold_ms):
            return {"type": "gaze", "x": x, "y": y, "holdMs": hold_ms}
        case ReleaseGaze():
            return {"type": "gaze_release"}
        case SetExpression(name=name, intensity=intensity):
            msg = {"type": "expression", "name": name}
            if intensity < 1.0:
                msg["intensity"] = intensity
            return msg
        case Blink():
            return {"type": "blink"}
        case Gesture(name=name):
            return {"type": "gesture", "name": name}
        case SetIdle(enabled=enabled):
            return {"type": "idle", "enabled": enabled}
        case Reset():
            return {"type": "reset"}
    raise TypeError(f"no protocol v1 message for {cmd!r}")
