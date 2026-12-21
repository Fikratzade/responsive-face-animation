from __future__ import annotations

import logging
from typing import Iterable, Protocol, Sequence

from ..commands import Command

log = logging.getLogger(__name__)


class FaceOutput(Protocol):
    """A face the brain can drive. Implement this to attach a new renderer.

    `send` is called from the camera loop and must not block: queue the work
    and deliver it in the background if it involves I/O. If the face is not
    reachable, drop the commands quietly; the brain keeps running.
    """

    def start(self) -> None: ...

    def send(self, commands: Sequence[Command]) -> None: ...

    def close(self) -> None: ...


class MultiOutput:
    """Fan out to several faces at once (e.g. the canvas face plus a console log)."""

    def __init__(self, outputs: Iterable[FaceOutput]):
        self.outputs = list(outputs)

    def start(self) -> None:
        for o in self.outputs:
            o.start()

    def send(self, commands: Sequence[Command]) -> None:
        if not commands:
            return
        for o in self.outputs:
            try:
                o.send(commands)
            except Exception:
                log.exception("output %s failed", type(o).__name__)

    def close(self) -> None:
        for o in self.outputs:
            try:
                o.close()
            except Exception:
                log.exception("output %s failed to close", type(o).__name__)
