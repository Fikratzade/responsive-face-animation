from __future__ import annotations

from typing import Protocol, Sequence

from ..types import FaceObservation, Frame


class FacePerceiver(Protocol):
    """Finds faces in a frame. Implement this to swap MediaPipe for another model."""

    def detect(self, frame: Frame, timestamp: float) -> Sequence[FaceObservation]:
        """timestamp: monotonic seconds, strictly increasing between calls."""
        ...

    def close(self) -> None: ...
