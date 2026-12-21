"""The brain: runs behaviors on each percept and collects their commands."""

from __future__ import annotations

import logging
from typing import Iterable, Sequence

from .behaviors.base import Behavior
from .commands import Command
from .types import Percept

log = logging.getLogger(__name__)


class Brain:
    """Pure decision layer. Knows nothing about cameras, models or renderers.

    Behaviors are run in order. A behavior that raises is logged and skipped
    for that frame, so one faulty skill cannot stop the robot.
    """

    def __init__(self, behaviors: Iterable[Behavior]):
        self.behaviors = list(behaviors)

    def step(self, percept: Percept) -> list[Command]:
        out: list[Command] = []
        for b in self.behaviors:
            try:
                out.extend(b.update(percept))
            except Exception:
                log.exception("behavior %s failed", type(b).__name__)
        return out

    def shutdown(self) -> list[Command]:
        out: list[Command] = []
        for b in self.behaviors:
            try:
                out.extend(b.shutdown())
            except Exception:
                log.exception("behavior %s failed on shutdown", type(b).__name__)
        return out


def describe(commands: Sequence[Command]) -> str:
    return ", ".join(repr(c) for c in commands)
