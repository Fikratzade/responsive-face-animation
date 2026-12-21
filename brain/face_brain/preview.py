"""Optional debug window: what the camera sees and what the brain thinks."""

from __future__ import annotations

import cv2

from .types import Frame, Percept

WINDOW = "face_brain"


class Preview:
    def __init__(self, gaze=None, smile=None, output=None):
        self.gaze = gaze
        self.smile = smile
        self.output = output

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
        if self.gaze is not None:
            g = self.gaze.current
            lines.append("gaze: idle" if g is None else f"gaze: x {g[0]:+.2f}  y {g[1]:+.2f}")
            if g is not None:  # where the robot looks, drawn in the face's (viewer's) space
                cx, cy = int((g[0] + 1) / 2 * w), int((g[1] + 1) / 2 * h)
                cv2.circle(img, (cx, cy), 10, (0, 200, 255), 2)
        if self.smile is not None:
            s = self.smile.score
            lines.append(f"smile: {s:.2f} {'(smiling back)' if self.smile.smiling else ''}")
            cv2.rectangle(img, (10, h - 24), (10 + int(200 * s), h - 10),
                          (80, 220, 120) if self.smile.smiling else (200, 200, 200), -1)
            cv2.rectangle(img, (10, h - 24), (210, h - 10), (255, 255, 255), 1)
        if self.output is not None and hasattr(self.output, "connected"):
            lines.append("face: connected" if self.output.connected else "face: not connected")
        for i, text in enumerate(lines):
            cv2.putText(img, text, (10, 24 + i * 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                        (0, 0, 0), 3, cv2.LINE_AA)
            cv2.putText(img, text, (10, 24 + i * 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                        (255, 255, 255), 1, cv2.LINE_AA)

        cv2.imshow(WINDOW, img)
        key = cv2.waitKey(1) & 0xFF
        closed = cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1
        return key not in (ord("q"), 27) and not closed

    def close(self) -> None:
        cv2.destroyAllWindows()
