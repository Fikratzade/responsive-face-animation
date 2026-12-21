"""Command line entry point: python -m face_brain --help"""

from __future__ import annotations

import argparse
import logging
import os

from .app import AppConfig, build_and_run


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(prog="face_brain",
                                description="Webcam brain for the robot face.")
    p.add_argument("--camera", type=int, default=None,
                   help="camera index (default: the last one that worked, else 0)")
    p.add_argument("--backend", choices=["any", "msmf", "dshow", "v4l2"], default=None,
                   help="OpenCV capture backend (default: the last one that worked, "
                        "else msmf on Windows)")
    p.add_argument("--no-auto-camera", action="store_true",
                   help="don't switch cameras by itself when the picture is black or frozen")
    p.add_argument("--list-cameras", action="store_true", help="list working camera indices and exit")
    p.add_argument("--size", default="640x480", help="capture size WxH (default 640x480)")
    p.add_argument("--face-url", default="ws://localhost:5173/ws",
                   help="WebSocket relay of the face renderer (default ws://localhost:5173/ws)")
    p.add_argument("--no-face", action="store_true",
                   help="don't connect to a face; only log commands")
    p.add_argument("--no-preview", action="store_true", help="no debug window (headless, e.g. a Pi)")
    p.add_argument("--no-gaze", action="store_true", help="disable gaze following")
    p.add_argument("--no-emotions", action="store_true", help="don't react to facial expressions")
    p.add_argument("--no-gestures", action="store_true", help="don't answer nods, shakes, tilts, winks")
    p.add_argument("--personality", choices=["playful", "mirror"], default="playful",
                   help="playful (default): mirrors and sometimes answers in a fun way; mirror: copies you")
    p.add_argument("--no-mirror", action="store_true",
                   help="camera image is already mirrored (don't flip gaze x)")
    p.add_argument("-v", "--verbose", action="store_true", help="debug logging, including every gaze command")
    return p.parse_args(argv)


def main(argv=None) -> None:
    args = parse_args(argv)
    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
                        datefmt="%H:%M:%S")
    if args.verbose:
        logging.getLogger("face_brain").setLevel(logging.DEBUG)
    os.environ.setdefault("GLOG_minloglevel", "2")  # quieter MediaPipe native logs

    if args.list_cameras:
        from .sources.opencv_camera import BACKEND_NAMES, BACKENDS, list_cameras
        for name in [args.backend] if args.backend else BACKEND_NAMES:
            cams = list_cameras(backend=BACKENDS[name])
            for i, w, h, mean in cams:
                print(f"{name:5s} camera {i}: {w}x{h}  brightness {mean}"
                      f"{'  (black)' if mean <= 3 else ''}")
            if not cams:
                print(f"{name:5s} no camera found")
        return

    w, h = (int(v) for v in args.size.lower().split("x"))
    cfg = AppConfig(camera=args.camera, backend=args.backend, auto_camera=not args.no_auto_camera, width=w, height=h,
                    face_url=None if args.no_face else args.face_url,
                    preview=not args.no_preview,
                    enable_gaze=not args.no_gaze, enable_emotions=not args.no_emotions,
                    enable_gestures=not args.no_gestures, personality=args.personality,
                    log_gaze=args.verbose)
    cfg.gaze.mirror = not args.no_mirror
    build_and_run(cfg)


if __name__ == "__main__":
    main()
