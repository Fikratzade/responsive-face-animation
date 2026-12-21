"""face_brain: the robot's "brain". Camera in, face commands out.

Layers (each behind a small interface, so any of them can be swapped):

    FrameSource  ->  FacePerceiver  ->  Brain (Behaviors)  ->  FaceOutput(s)
    (camera)         (MediaPipe)        (pure logic)           (renderer, console, ...)

Only `Brain` and the behaviors hold decisions. They see neutral observations
and emit neutral commands, so they don't know which camera, model or renderer
is attached.
"""

__version__ = "0.1.0"
