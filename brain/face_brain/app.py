"""The run loop and the one place where concrete parts are chosen and wired."""

from __future__ import annotations

import logging
import time

import numpy as np
from dataclasses import dataclass, field

from .behaviors import (POLICIES, EmotionConfig, EmotionResponse, GazeFollow, GazeFollowConfig,
                        HeadGestureConfig, HeadGestures)
from .brain import Brain
from .outputs import ConsoleOutput, FaceOutput, MultiOutput
from .perception.base import FacePerceiver
from .sources.base import FrameSource
from .types import Percept

log = logging.getLogger(__name__)

_NO_FRAME = np.zeros((360, 640, 3), dtype=np.uint8)


@dataclass
class AppConfig:
    camera: int | None = None  # None: last working camera (settings.local.json), else 0
    backend: str | None = None  # "msmf", "dshow", ...; None: last working, else platform default
    auto_camera: bool = True  # switch to another camera when the feed is black or dead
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
            t = time.monotonic()
            if frame is None:
                # No picture right now (camera switching or gone). Keep the brain and the
                # preview running, so the face calms down and the keys still work.
                time.sleep(0.03)
                frame = _NO_FRAME
                percept = Percept(timestamp=t)
            else:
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
    from .settings import Settings
    from .sources.opencv_camera import BACKEND_NAMES
    from .sources.selectable_camera import CameraChoice, SelectableCamera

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

    settings = Settings()
    saved = settings.get("camera", {})
    choice = CameraChoice(
        index=cfg.camera if cfg.camera is not None else int(saved.get("index", 0)),
        backend=cfg.backend or saved.get("backend") or BACKEND_NAMES[0])
    camera = SelectableCamera(
        choice, cfg.width, cfg.height, auto_fallback=cfg.auto_camera,
        on_change=lambda c: settings.update(camera={"index": c.index, "backend": c.backend}))

    preview = None
    if cfg.preview:
        from .preview import Preview
        preview = Preview(gaze=gaze, emotion=emotion, output=face_out,
                          keys=camera_keys(camera),
                          status=[lambda: f"{camera.choice}: {camera.status}"
                                          + ("" if camera.auto_fallback else "  (auto off)")])

    run(source=camera,
        perceiver=MediaPipeFacePerceiver(keep_landmarks=cfg.preview),
        brain=Brain(behaviors),
        output=MultiOutput(outputs),
        preview=preview)


def camera_keys(camera) -> dict:
    """Preview window keys for switching the camera while running."""
    def toggle_auto():
        camera.auto_fallback = not camera.auto_fallback
        log.info("automatic camera switching %s", "on" if camera.auto_fallback else "off")

    keys = {
        "c": ("next camera", camera.next_camera),
        "b": ("backend", camera.next_backend),
        "a": ("auto switch", toggle_auto),
        "0": ("0-3 pick", lambda: camera.select(index=0)),
    }
    for i in range(1, camera.max_index):
        keys[str(i)] = ("", lambda i=i: camera.select(index=i))
    keys["q"] = ("quit", lambda: None)
    return keys
