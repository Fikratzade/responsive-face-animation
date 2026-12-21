from __future__ import annotations

from typing import Protocol, Sequence

from ..commands import Command
from ..types import Percept


class Behavior(Protocol):
    """One reflex or skill of the robot.

    `update` is called once per camera frame and must return quickly (it runs
    in the camera loop). Pure logic only: no I/O, no sleeping, no knowledge of
    the renderer. Time comes from `percept.timestamp`, which makes behaviors
    deterministic and unit-testable with fake percepts.

    Slow skills (for example an occasional cloud AI call) keep the same shape:
    start the slow work on a background thread or task inside the behavior and,
    on later updates, return the commands it produced once they are ready.
    """

    def update(self, percept: Percept) -> Sequence[Command]: ...

    def shutdown(self) -> Sequence[Command]:
        """Commands that leave the face in a calm state when the brain stops."""
        ...
