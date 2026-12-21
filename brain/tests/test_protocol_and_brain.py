import unittest

from face_brain.brain import Brain
from face_brain.commands import (Blink, Gesture, LookAt, ReleaseGaze, Reset, SetExpression,
                                 SetIdle)
from face_brain.outputs.face_protocol_v1 import to_message

from .helpers import percept


class ProtocolV1Test(unittest.TestCase):
    def test_messages(self):
        self.assertEqual(to_message(LookAt(0.5, -0.2, 800)),
                         {"type": "gaze", "x": 0.5, "y": -0.2, "holdMs": 800})
        self.assertEqual(to_message(ReleaseGaze()), {"type": "gaze_release"})
        self.assertEqual(to_message(SetExpression("happy")), {"type": "expression", "name": "happy"})
        self.assertEqual(to_message(SetExpression("happy", 0.6)),
                         {"type": "expression", "name": "happy", "intensity": 0.6})
        self.assertEqual(to_message(Blink()), {"type": "blink"})
        self.assertEqual(to_message(Gesture("nod")), {"type": "gesture", "name": "nod"})
        self.assertEqual(to_message(SetIdle(False)), {"type": "idle", "enabled": False})
        self.assertEqual(to_message(Reset()), {"type": "reset"})


class BrainTest(unittest.TestCase):
    def test_failing_behavior_does_not_stop_others(self):
        class Broken:
            def update(self, p): raise RuntimeError("boom")
            def shutdown(self): return []

        class Blinker:
            def update(self, p): return [Blink()]
            def shutdown(self): return [Reset()]

        brain = Brain([Broken(), Blinker()])
        with self.assertLogs("face_brain.brain", "ERROR"):
            self.assertEqual(brain.step(percept(0.0)), [Blink()])
        self.assertEqual(brain.shutdown(), [Reset()])


if __name__ == "__main__":
    unittest.main()
