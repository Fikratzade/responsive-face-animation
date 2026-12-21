"""The run loop and the one place where concrete parts are chosen and wired."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field

from .behaviors import (POLICIES, EmotionConfig, EmotionResponse, GazeFollow, GazeFollowConfig,
                        HeadGestureConfig, HeadGestures)
from .brain import Brain
from .outputs import ConsoleOutput, FaceOutput, MultiOutput
from .perception.base import FacePerceiver
from .sources.base import FrameSource
from .types import Percept

log = logging.getLogger(__name__)


@dataclass
class AppConfig:
    camera: int = 0
    backend: int | None = None  # OpenCV CAP_* constant; None = platform default
    width: int = 640
    height: int = 480
    face_url: str | None = "ws://localhost:5173/ws"  # None: no renderer, console only
    preview: bool = True
    gaze: GazeFollowConfig = field(default_factory=GazeFollowConfig)
    emotion: EmotionConfig = field(default_factory=EmotionConfig)
    gestures: HeadGestureConfig = field(default_factory=HeadGestureConfig)
    personality: str = "playful"  # key of behaviors.POLICIES
    enable_gaze: bool = True
    enable_emotions: bool = True
    enable_gestures: bool = True
    log_gaze: bool = False  # also print every LookAt to the console


def run(source: FrameSource, perceiver: FacePerceiver, brain: Brain, output: FaceOutput,
        preview=None) -> None:
    """Camera loop. Ends on Ctrl+C or when the preview window is closed."""
    source.open()
    output.start()
    frames, fps, fps_t = 0, 0.0, time.monotonic()
    try:
        while True:
            frame = source.read()
            if frame is None:
                time.sleep(0.01)
                continue
            t = time.monotonic()
            percept = Percept(timestamp=t, faces=perceiver.detect(frame, t))
            output.send(brain.step(percept))

            frames += 1
            if t - fps_t >= 1.0:
                fps, frames, fps_t = frames / (t - fps_t), 0, t
                log.debug("%.1f fps, %d face(s)", fps, len(percept.faces))
            if preview is not None and not preview.show(frame, percept, fps):
                break
    except KeyboardInterrupt:
        pass
    finally:
        log.info("stopping")
        output.send(brain.shutdown())
        output.close()
        perceiver.close()
        source.close()
        if preview is not None:
            preview.close()


def build_and_run(cfg: AppConfig) -> None:
    """Composition root for the laptop: OpenCV webcam + MediaPipe + canvas face.

    A Raspberry Pi build swaps only the parts chosen here (for example a
    Picamera2 FrameSource); Brain and behaviors stay unchanged.
    """
    # Imported here so the pure logic (and its tests) don't need OpenCV/MediaPipe loaded.
    from .perception.mediapipe_face import MediaPipeFacePerceiver
    from .sources.opencv_camera import OpenCVCamera

    behaviors = []
    gaze = emotion = None
    if cfg.enable_gaze:
        gaze = GazeFollow(cfg.gaze)
        behaviors.append(gaze)
    if cfg.enable_emotions:
        cfg.emotion.policy = POLICIES[cfg.personality]
        emotion = EmotionResponse(cfg.emotion)
        behaviors.append(emotion)
    if cfg.enable_gestures:
        behaviors.append(HeadGestures(cfg.gestures))

    outputs: list[FaceOutput] = [ConsoleOutput(show_gaze=cfg.log_gaze)]
    face_out = None
    if cfg.face_url:
        from .outputs.websocket_face import WebSocketFaceOutput
        face_out = WebSocketFaceOutput(cfg.face_url)
        outputs.append(face_out)

    preview = None
    if cfg.preview:
        from .preview import Preview
        preview = Preview(gaze=gaze, emotion=emotion, output=face_out)

    camera_kwargs = {} if cfg.backend is None else {"backend": cfg.backend}
    run(source=OpenCVCamera(cfg.camera, cfg.width, cfg.height, **camera_kwargs),
        perceiver=MediaPipeFacePerceiver(keep_landmarks=cfg.preview),
        brain=Brain(behaviors),
        output=MultiOutput(outputs),
        preview=preview)
