import unittest

from face_brain.behaviors import GazeFollow, GazeFollowConfig
from face_brain.commands import LookAt, ReleaseGaze

from .helpers import face, percept


class GazeFollowTest(unittest.TestCase):
    def test_mirrors_x_so_the_robot_looks_at_the_person(self):
        g = GazeFollow(GazeFollowConfig(gain_x=1.0, gain_y=1.0))
        # Person on the left of the camera image is on the viewer's right.
        self.assertEqual(g.target_for(0.25, 0.5), (0.5, 0.0))
        g.cfg.mirror = False
        self.assertEqual(g.target_for(0.25, 0.5), (-0.5, 0.0))

    def test_clamps_to_face_range(self):
        g = GazeFollow(GazeFollowConfig(gain_x=3.0, gain_y=3.0))
        self.assertEqual(g.target_for(0.0, 1.0), (1.0, 1.0))

    def test_rate_limited_and_dead_zone(self):
        g = GazeFollow(GazeFollowConfig(rate_hz=10))
        self.assertIsInstance(g.update(percept(0.0, face()))[0], LookAt)
        self.assertEqual(g.update(percept(0.05, face(0.51))), [])  # too soon
        self.assertEqual(g.update(percept(0.2, face(0.505))), [])  # inside the dead zone
        cmds = g.update(percept(0.6, face(0.2)))
        self.assertEqual(len(cmds), 1)
        self.assertGreater(cmds[0].x, 0)

    def test_refreshes_before_hold_expires(self):
        g = GazeFollow(GazeFollowConfig(hold_ms=1000))
        g.update(percept(0.0, face()))
        self.assertEqual(g.update(percept(0.3, face())), [])
        self.assertIsInstance(g.update(percept(0.55, face()))[0], LookAt)

    def test_releases_after_face_lost(self):
        g = GazeFollow(GazeFollowConfig(lost_after_s=0.5))
        g.update(percept(0.0, face()))
        self.assertEqual(g.update(percept(0.3)), [])
        self.assertEqual(g.update(percept(0.6)), [ReleaseGaze()])
        self.assertEqual(g.update(percept(1.0)), [])  # only once

    def test_follows_largest_face(self):
        g = GazeFollow(GazeFollowConfig(gain_x=1.0))
        cmd = g.update(percept(0.0, face(0.9, size=0.1), face(0.25, size=0.4)))[0]
        self.assertAlmostEqual(cmd.x, 0.5)


if __name__ == "__main__":
    unittest.main()
