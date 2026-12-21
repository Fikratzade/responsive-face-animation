"""Optional debug window: what the camera sees and what the brain thinks."""

from __future__ import annotations

from typing import Callable

import cv2

from .types import Frame, Percept

WINDOW = "face_brain"


class Preview:
    def __init__(self, gaze=None, emotion=None, output=None,
                 keys: dict[str, tuple[str, Callable[[], None]]] | None = None,
                 status: list[Callable[[], str]] | None = None):
        self.gaze = gaze
        self.emotion = emotion
        self.output = output
        # Extra key bindings: {"c": ("next camera", callback)}. Digits may be bound too.
        self.keys = keys or {}
        self.status = status or []

    def show(self, frame: Frame, percept: Percept, fps: float) -> bool:
        """Draw and display. Returns False when the user pressed q or Esc."""
        h, w = frame.shape[:2]
        img = frame.copy()
        primary = percept.primary_face
        for f in percept.faces:
            color = (80, 220, 120) if f is primary else (160, 160, 160)
            x0, y0 = int((f.center_x - f.width / 2) * w), int((f.center_y - f.height / 2) * h)
            x1, y1 = int((f.center_x + f.width / 2) * w), int((f.center_y + f.height / 2) * h)
            cv2.rectangle(img, (x0, y0), (x1, y1), color, 2)
            for i, (px, py) in enumerate(f.landmarks):
                if i % 6 == 0:
                    cv2.circle(img, (int(px * w), int(py * h)), 1, color, -1)

        # Show it like a mirror, which is what people expect from a selfie view.
        img = cv2.flip(img, 1)

        lines = [f"{fps:4.1f} fps   faces: {len(percept.faces)}"]
        lines += [s() for s in self.status]
        if self.gaze is not None:
            g = self.gaze.current
            lines.append("gaze: idle" if g is None else f"gaze: x {g[0]:+.2f}  y {g[1]:+.2f}")
            if g is not None:  # where the robot looks, drawn in the face's (viewer's) space
                cx, cy = int((g[0] + 1) / 2 * w), int((g[1] + 1) / 2 * h)
                cv2.circle(img, (cx, cy), 10, (0, 200, 255), 2)
        if self.emotion is not None:
            e = self.emotion
            r = e.reaction
            answer = "" if r is None else f" -> {r.expression}" + (f" + {r.gesture}" if r.gesture else "")
            lines.append(f"you: {e.current or 'neutral'}{answer}")
            # One bar per emotion score; the threshold to react is the tick mark.
            for i, (name, s) in enumerate(e.scores.items()):
                y = h - 14 - (len(e.scores) - 1 - i) * 18
                active = name == e.current
                cv2.putText(img, name, (10, y + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45,
                            (255, 255, 255), 1, cv2.LINE_AA)
                x0 = 90
                cv2.rectangle(img, (x0, y - 6), (x0 + int(160 * s), y + 4),
                              (80, 220, 120) if active else (200, 200, 200), -1)
                cv2.rectangle(img, (x0, y - 6), (x0 + 160, y + 4), (255, 255, 255), 1)
                tick = x0 + int(160 * e.cfg.on[name])
                cv2.line(img, (tick, y - 8), (tick, y + 6), (0, 200, 255), 1)
        if self.output is not None and hasattr(self.output, "connected"):
            lines.append("face: connected" if self.output.connected else "face: not connected")
        for i, text in enumerate(lines):
            cv2.putText(img, text, (10, 24 + i * 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                        (0, 0, 0), 3, cv2.LINE_AA)
            cv2.putText(img, text, (10, 24 + i * 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                        (255, 255, 255), 1, cv2.LINE_AA)

        if self.keys:
            help_text = "  ".join(f"[{k.upper()}] {label}" for k, (label, _) in self.keys.items()
                                  if label)
            cv2.putText(img, help_text, (10, h - 4 - 18 * (6 if self.emotion else 0) - 6),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 3, cv2.LINE_AA)
            cv2.putText(img, help_text, (10, h - 4 - 18 * (6 if self.emotion else 0) - 6),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 220, 255), 1, cv2.LINE_AA)

        cv2.imshow(WINDOW, img)
        key = cv2.waitKey(1) & 0xFF
        closed = cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1
        if key != 0xFF and chr(key).lower() in self.keys:
            self.keys[chr(key).lower()][1]()
        return key not in (ord("q"), 27) and not closed

    def close(self) -> None:
        cv2.destroyAllWindows()
