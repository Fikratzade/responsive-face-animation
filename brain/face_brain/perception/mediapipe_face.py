"""MediaPipe Face Landmarker: 478 landmarks + 52 expression blendshapes per face."""

from __future__ import annotations

import logging
import math
from pathlib import Path
from typing import Sequence

import cv2
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

from ..types import FaceObservation, Frame

log = logging.getLogger(__name__)

DEFAULT_MODEL = Path(__file__).resolve().parents[2] / "models" / "face_landmarker.task"
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_landmarker/"
             "face_landmarker/float16/latest/face_landmarker.task")


class MediaPipeFacePerceiver:
    def __init__(self, model_path: Path = DEFAULT_MODEL, max_faces: int = 2,
                 keep_landmarks: bool = False):
        if not model_path.exists():
            raise FileNotFoundError(
                f"model not found: {model_path}\nDownload it with:\n"
                f"  Invoke-WebRequest {MODEL_URL} -OutFile {model_path}")
        options = vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(model_path)),
            running_mode=vision.RunningMode.VIDEO,
            num_faces=max_faces,
            output_face_blendshapes=True,
            output_facial_transformation_matrixes=True,  # head pose
        )
        self._landmarker = vision.FaceLandmarker.create_from_options(options)
        self._keep_landmarks = keep_landmarks
        self._last_ms = -1

    def detect(self, frame: Frame, timestamp: float) -> Sequence[FaceObservation]:
        ts_ms = max(int(timestamp * 1000), self._last_ms + 1)  # VIDEO mode needs increasing ms
        self._last_ms = ts_ms
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        result = self._landmarker.detect_for_video(
            mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ts_ms)

        faces = []
        for i, points in enumerate(result.face_landmarks):
            xs = [p.x for p in points]
            ys = [p.y for p in points]
            x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
            shapes = {}
            if result.face_blendshapes and i < len(result.face_blendshapes):
                shapes = {c.category_name: c.score for c in result.face_blendshapes[i]}
            pitch = yaw = roll = None
            mats = result.facial_transformation_matrixes
            if mats and i < len(mats):
                pitch, yaw, roll = _euler_degrees(mats[i])
            faces.append(FaceObservation(
                center_x=(x0 + x1) / 2,
                center_y=(y0 + y1) / 2,
                width=x1 - x0,
                height=y1 - y0,
                blendshapes=shapes,
                pitch=pitch, yaw=yaw, roll=roll,
                landmarks=list(zip(xs, ys)) if self._keep_landmarks else (),
            ))
        return faces

    def close(self) -> None:
        self._landmarker.close()


def _euler_degrees(matrix) -> tuple[float, float, float]:
    """Pitch, yaw, roll (degrees) from MediaPipe's 4x4 face transformation matrix."""
    r = [[float(matrix[row][col]) for col in range(3)] for row in range(3)]
    pitch = math.degrees(math.atan2(r[2][1], r[2][2]))
    yaw = math.degrees(math.asin(max(-1.0, min(1.0, -r[2][0]))))
    roll = math.degrees(math.atan2(r[1][0], r[0][0]))
    return pitch, yaw, roll
