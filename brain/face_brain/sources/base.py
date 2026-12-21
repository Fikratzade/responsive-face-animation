from __future__ import annotations

from typing import Protocol

from ..types import Frame


class FrameSource(Protocol):
    """Anything that yields BGR frames. Implement this for a new camera."""

    def open(self) -> None: ...

    def read(self) -> Frame | None:
        """Return the next frame, or None if none is available right now."""
        ...

    def close(self) -> None: ...
