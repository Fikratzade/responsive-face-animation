"""Behaviors: small, independent reflexes. Each reads Percepts and emits Commands."""

from .base import Behavior
from .gaze_follow import GazeFollow, GazeFollowConfig
from .smile_mirror import SmileMirror, SmileMirrorConfig

__all__ = ["Behavior", "GazeFollow", "GazeFollowConfig", "SmileMirror", "SmileMirrorConfig"]
