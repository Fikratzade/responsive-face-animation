"""Neutral data types shared by all layers. No OpenCV, MediaPipe or network here."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Mapping, Sequence

import numpy as np

# A camera frame: H x W x 3, uint8, BGR (OpenCV convention).
Frame = np.ndarray


@dataclass(frozen=True, slots=True)
class FaceObservation:
    """What the perceiver saw of one face, in normalised image coordinates.

    Coordinates are raw camera image space: x 0 (left of the image) .. 1 (right),
    y 0 (top) .. 1 (bottom). No mirroring is applied here; that is a brain decision.
    """

    center_x: float
    center_y: float
    width: float  # face box width as a fraction of the image width
    height: float  # face box height as a fraction of the image height
    # Expression coefficients 0..1 keyed by ARKit-style names, e.g. "mouthSmileLeft".
    blendshapes: Mapping[str, float] = field(default_factory=dict)
    # Head pose in degrees, if the perceiver provides it. Signs: pitch > 0 chin up,
    # yaw > 0 turned to the image's right, roll > 0 tilted. Behaviors should rely on
    # changes and magnitudes rather than exact signs.
    pitch: float | None = None
    yaw: float | None = None
    roll: float | None = None
    # Optional landmark points (x, y) for debug drawing. Never needed by behaviors.
    landmarks: Sequence[tuple[float, float]] = ()

    def blend(self, name: str) -> float:
        return float(self.blendshapes.get(name, 0.0))


@dataclass(frozen=True, slots=True)
class Percept:
    """Everything the brain gets for one moment in time."""

    timestamp: float  # seconds, monotonic clock
    faces: Sequence[FaceObservation] = ()

    @property
    def primary_face(self) -> FaceObservation | None:
        """The face the robot should attend to: the largest (usually the closest)."""
        if not self.faces:
            return None
        return max(self.faces, key=lambda f: f.width * f.height)
