import unittest

from face_brain.behaviors import SmileMirror, SmileMirrorConfig
from face_brain.behaviors.smile_mirror import smile_score
from face_brain.commands import SetExpression

from .helpers import face, percept


def run(m, start, scores, dt=0.05):
    out, t = [], start
    for s in scores:
        out += m.update(percept(t, face(smile=s)))
        t += dt
    return out, t


class SmileMirrorTest(unittest.TestCase):
    def test_score(self):
        self.assertAlmostEqual(smile_score({"mouthSmileLeft": 0.2, "mouthSmileRight": 0.6}), 0.4)

    def test_smiles_back_then_stops(self):
        m = SmileMirror()
        out, t = run(m, 0.0, [0.0] * 5 + [0.8] * 20)
        self.assertTrue(m.smiling)
        self.assertEqual(out[0].name, "happy")
        out, t = run(m, t, [0.0] * 20)
        self.assertFalse(m.smiling)
        self.assertEqual(out[-1], SetExpression("neutral"))

    def test_hysteresis_no_flicker_between_thresholds(self):
        m = SmileMirror()
        run(m, 0.0, [0.8] * 20)
        out, _ = run(m, 1.0, [0.35] * 40)  # between off (0.25) and on (0.45)
        self.assertTrue(m.smiling)
        self.assertNotIn(SetExpression("neutral"), out)

    def test_intensity_follows_score(self):
        m = SmileMirror()
        out, t = run(m, 0.0, [0.5] * 20)
        first = [c for c in out if c.name == "happy"][0].intensity
        out, _ = run(m, t, [0.95] * 20)
        self.assertGreater(out[-1].intensity, first)
        self.assertLessEqual(out[-1].intensity, 1.0)

    def test_stops_when_face_lost(self):
        m = SmileMirror(SmileMirrorConfig(lost_after_s=0.5))
        _, t = run(m, 0.0, [0.9] * 20)
        self.assertEqual(m.update(percept(t + 0.6)), [SetExpression("neutral")])

    def test_shutdown_returns_to_neutral(self):
        m = SmileMirror()
        run(m, 0.0, [0.9] * 20)
        self.assertEqual(m.shutdown(), [SetExpression("neutral")])


if __name__ == "__main__":
    unittest.main()
