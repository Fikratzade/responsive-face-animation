import math
import unittest

from face_brain.behaviors import HeadGestures
from face_brain.behaviors.head_gestures import count_swings
from face_brain.commands import Gesture
from face_brain.types import FaceObservation, Percept


def pose(t, pitch=0.0, yaw=0.0, roll=0.0, blink=(0.05, 0.05)):
    f = FaceObservation(0.5, 0.5, 0.3, 0.3, pitch=pitch, yaw=yaw, roll=roll,
                        blendshapes={"eyeBlinkLeft": blink[0], "eyeBlinkRight": blink[1]})
    return Percept(t, [f])


def run(g, frames):
    out = []
    for p in frames:
        out += g.update(p)
    return out


def wave(axis, amp=12.0, hz=2.0, seconds=1.2, dt=1 / 30):
    n = int(seconds / dt)
    return [pose(i * dt, **{axis: amp * math.sin(2 * math.pi * hz * i * dt)}) for i in range(n)]


class HeadGesturesTest(unittest.TestCase):
    def test_count_swings(self):
        self.assertEqual(count_swings([0, 1, 2, 3], 5), 0)
        self.assertEqual(count_swings([0, -10, 0], 5), 2)
        self.assertEqual(count_swings([0, 10, -10, 10], 5), 3)

    def test_nod_back(self):
        self.assertEqual(run(HeadGestures(), wave("pitch")), [Gesture("nod")])

    def test_shake_back(self):
        self.assertEqual(run(HeadGestures(), wave("yaw")), [Gesture("shake")])

    def test_small_jitter_is_nothing(self):
        self.assertEqual(run(HeadGestures(), wave("pitch", amp=2.0) + wave("yaw", amp=2.0)), [])

    def test_tilt_back_once(self):
        frames = [pose(i / 30, roll=20.0) for i in range(60)]
        self.assertEqual(run(HeadGestures(), frames), [Gesture("tilt")])

    def test_wink_back(self):
        frames = ([pose(i / 30) for i in range(5)]
                  + [pose(5 / 30 + i / 30, blink=(0.8, 0.1)) for i in range(8)]
                  + [pose(13 / 30 + i / 30) for i in range(5)])
        self.assertEqual(run(HeadGestures(), frames), [Gesture("wink")])

    def test_both_eyes_closed_is_a_blink_not_a_wink(self):
        frames = [pose(i / 30, blink=(0.9, 0.9)) for i in range(8)] + [pose(1)]
        self.assertEqual(run(HeadGestures(), frames), [])


if __name__ == "__main__":
    unittest.main()
