"""Face outputs: deliver brain Commands to a face. Add one per renderer."""

from .base import FaceOutput, MultiOutput
from .console import ConsoleOutput

__all__ = ["FaceOutput", "MultiOutput", "ConsoleOutput"]
