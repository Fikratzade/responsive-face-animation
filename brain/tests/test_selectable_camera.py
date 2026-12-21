import unittest
from unittest import mock

import numpy as np

from face_brain.sources import selectable_camera
from face_brain.sources.selectable_camera import CameraChoice, SelectableCamera

BRIGHT = np.full((48, 64, 3), 120, np.uint8)
BLACK = np.zeros((48, 64, 3), np.uint8)


def fake_camera_class(world):
    """world: {(index, backend_const): frame, or None (opens but gives no frames)}. Missing keys can't open."""

    class FakeCamera:
        def __init__(self, index, width, height, backend):
            self.key = (index, backend)

        def open(self):
            if self.key not in world:
                raise RuntimeError("cannot open")

        def read(self):
            return world[self.key]

        def close(self):
            pass

    return FakeCamera


class SelectableCameraTest(unittest.TestCase):
    def make(self, world, choice=CameraChoice(0, "msmf"), **kw):
        patcher = mock.patch.object(selectable_camera, "OpenCVCamera", fake_camera_class(world))
        patcher.start()
        self.addCleanup(patcher.stop)
        saved = []
        cam = SelectableCamera(choice, max_index=3, backends=("msmf", "dshow"),
                               on_change=saved.append, **kw)
        cam.open()
        return cam, saved

    def key(self, i, b):
        return (i, selectable_camera.BACKENDS[b])

    def test_black_feed_falls_back_to_a_working_camera(self):
        world = {self.key(0, "msmf"): BLACK, self.key(1, "msmf"): None,
                 self.key(0, "dshow"): BRIGHT}
        cam, saved = self.make(world, fallback_after_s=0.0)
        for _ in range(5):
            frame = cam.read()
        self.assertIs(frame, BRIGHT)
        self.assertEqual((cam.choice.index, cam.choice.backend), (0, "dshow"))
        self.assertEqual(saved, [cam.choice])  # remembered once it really worked

    def test_no_fallback_when_disabled(self):
        world = {self.key(0, "msmf"): BLACK, self.key(1, "msmf"): BRIGHT}
        cam, saved = self.make(world, fallback_after_s=0.0, auto_fallback=False)
        for _ in range(5):
            cam.read()
        self.assertEqual(cam.choice.index, 0)
        self.assertEqual(cam.status, "black image")
        self.assertEqual(saved, [])

    def test_manual_switching_skips_cameras_that_dont_open(self):
        world = {self.key(0, "msmf"): BRIGHT, self.key(2, "msmf"): BRIGHT,
                 self.key(2, "dshow"): BRIGHT}
        cam, _ = self.make(world)
        cam.next_camera()
        self.assertEqual(cam.choice.index, 2)
        cam.next_backend()
        self.assertEqual(cam.choice.backend, "dshow")
        self.assertFalse(cam.select(index=1))

    def test_unopenable_start_falls_back(self):
        cam, _ = self.make({self.key(1, "msmf"): BRIGHT}, choice=CameraChoice(0, "msmf"))
        self.assertEqual(cam.choice.index, 1)


if __name__ == "__main__":
    unittest.main()
