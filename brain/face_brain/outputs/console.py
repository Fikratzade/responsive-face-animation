"""Prints commands. Handy without any renderer running."""

from __future__ import annotations

import logging
from typing import Sequence

from ..commands import Command, LookAt

log = logging.getLogger("face_brain.console")


class ConsoleOutput:
    def __init__(self, show_gaze: bool = False):
        self.show_gaze = show_gaze  # LookAt streams at ~15 Hz; off by default to keep logs readable

    def start(self) -> None:
        pass

    def send(self, commands: Sequence[Command]) -> None:
        for c in commands:
            if isinstance(c, LookAt) and not self.show_gaze:
                continue
            log.info("-> %r", c)

    def close(self) -> None:
        pass
