#!/usr/bin/env python3
"""
Tiny command sender for the robot face. Standard library only, so it runs
anywhere Python 3.8+ does (including a Raspberry Pi) with nothing to install.

It is also a reference for the future camera "brain": the brain only needs to
open a WebSocket to the relay and send the same JSON messages.

Examples:
    python tools/face_send.py happy
    python tools/face_send.py sad --intensity 0.6
    python tools/face_send.py gesture nod
    python tools/face_send.py gaze 0.5 -0.2
    python tools/face_send.py blink
    python tools/face_send.py raw '{"type": "expression", "name": "curious"}'
    python tools/face_send.py demo          # a scripted little show
    python tools/face_send.py --url ws://192.168.1.20:5173/ws happy
"""
import argparse
import base64
import json
import math
import os
import socket
import struct
import sys
import time
from urllib.parse import urlparse

EXPRESSIONS = ["neutral", "happy", "sad", "surprised", "angry", "sleepy", "curious"]
GESTURES = ["nod", "shake", "tilt", "bounce", "wink", "look_around"]


class FaceClient:
    """Minimal WebSocket client (RFC 6455): handshake + masked text frames. Send-only."""

    def __init__(self, url: str):
        u = urlparse(url)
        if u.scheme != "ws":
            raise ValueError("only ws:// URLs are supported by this tiny client")
        self.sock = socket.create_connection((u.hostname, u.port or 80), timeout=5)
        key = base64.b64encode(os.urandom(16)).decode()
        path = u.path or "/"
        request = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {u.hostname}:{u.port or 80}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(request.encode())
        response = b""
        while b"\r\n\r\n" not in response:
            chunk = self.sock.recv(1024)
            if not chunk:
                break
            response += chunk
        status = response.split(b"\r\n", 1)[0]
        if b" 101 " not in status:
            raise ConnectionError(f"WebSocket handshake failed: {status.decode(errors='replace')}")

    def send(self, message: dict) -> None:
        payload = json.dumps(message).encode()
        header = bytearray([0x81])  # FIN + text frame
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack("!H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack("!Q", n)
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + mask + masked)

    def close(self) -> None:
        try:
            self.sock.sendall(b"\x88\x80" + os.urandom(4))  # close frame
        finally:
            self.sock.close()


def demo(face: FaceClient) -> None:
    """A short scripted show, useful to check smoothness end to end."""
    steps = [
        ({"type": "expression", "name": "happy"}, 2.0),
        ({"type": "gesture", "name": "bounce"}, 1.5),
        ({"type": "expression", "name": "curious"}, 0.4),
        ({"type": "gesture", "name": "tilt"}, 2.0),
        ({"type": "expression", "name": "surprised"}, 1.6),
        ({"type": "expression", "name": "sad"}, 2.5),
        ({"type": "gesture", "name": "shake"}, 1.6),
        ({"type": "expression", "name": "sleepy"}, 3.0),
        ({"type": "expression", "name": "angry", "intensity": 0.7}, 2.0),
        ({"type": "expression", "name": "happy"}, 0.3),
        ({"type": "gesture", "name": "wink"}, 1.5),
        ({"type": "gesture", "name": "nod"}, 1.5),
    ]
    for msg, wait in steps:
        print("->", json.dumps(msg))
        face.send(msg)
        time.sleep(wait)
    # Stream gaze like a camera brain would: a slow circle at 30 Hz for 4 seconds.
    print("-> streaming gaze (circle) for 4 s")
    start = time.time()
    while (t := time.time() - start) < 4:
        face.send({"type": "gaze", "x": round(0.7 * math.cos(t * 2), 3), "y": round(0.5 * math.sin(t * 2), 3)})
        time.sleep(1 / 30)
    face.send({"type": "gaze_release"})
    face.send({"type": "expression", "name": "neutral"})


def build_message(args: argparse.Namespace) -> dict:
    cmd, rest = args.command, args.args
    if cmd in EXPRESSIONS:
        msg = {"type": "expression", "name": cmd}
        if args.intensity is not None:
            msg["intensity"] = args.intensity
        return msg
    if cmd == "gesture" and len(rest) == 1 and rest[0] in GESTURES:
        return {"type": "gesture", "name": rest[0]}
    if cmd == "gaze" and len(rest) == 2:
        return {"type": "gaze", "x": float(rest[0]), "y": float(rest[1])}
    if cmd in ("blink", "reset", "gaze_release"):
        return {"type": cmd}
    if cmd == "idle" and len(rest) == 1:
        return {"type": "idle", "enabled": rest[0].lower() in ("1", "on", "true")}
    if cmd == "raw" and len(rest) == 1:
        return json.loads(rest[0])
    sys.exit(f"Don't understand: {cmd} {' '.join(rest)}\n\n{__doc__}")


def main() -> None:
    p = argparse.ArgumentParser(description="Send commands to the robot face.", epilog=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("command", help="an expression name, or: gesture, gaze, blink, idle, reset, gaze_release, raw, demo")
    p.add_argument("args", nargs="*")
    p.add_argument("--intensity", type=float, default=None, help="expression strength 0..1")
    p.add_argument("--url", default=os.environ.get("FACE_URL", "ws://localhost:5173/ws"))
    args = p.parse_args()

    face = FaceClient(args.url)
    try:
        if args.command == "demo":
            demo(face)
        else:
            msg = build_message(args)
            face.send(msg)
            print("sent", json.dumps(msg))
            time.sleep(0.05)  # let the frame leave before closing
    finally:
        face.close()


if __name__ == "__main__":
    main()
