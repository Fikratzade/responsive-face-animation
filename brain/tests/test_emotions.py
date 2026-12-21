import random
import unittest

from face_brain.behaviors import EmotionConfig, EmotionResponse, Reaction
from face_brain.behaviors.emotion_response import MIRROR, PLAYFUL
from face_brain.commands import Gesture, SetExpression
from face_brain.emotions import EMOTIONS, Baseline, emotion_scores
from face_brain.types import FaceObservation, Percept

NEUTRAL = {"browDownLeft": 0.15, "browDownRight": 0.15, "eyeBlinkLeft": 0.1, "eyeBlinkRight": 0.1}
FACES = {
    "happy": {"mouthSmileLeft": 0.8, "mouthSmileRight": 0.8},
    "surprised": {"browInnerUp": 0.8, "browOuterUpLeft": 0.7, "browOuterUpRight": 0.7,
                  "eyeWideLeft": 0.6, "eyeWideRight": 0.6, "jawOpen": 0.5},
    "sad": {"mouthFrownLeft": 0.6, "mouthFrownRight": 0.6, "browInnerUp": 0.5},
    "angry": {"browDownLeft": 0.8, "browDownRight": 0.8, "noseSneerLeft": 0.4, "noseSneerRight": 0.4},
    "sleepy": {"jawOpen": 0.8, "eyeBlinkLeft": 0.7, "eyeBlinkRight": 0.7},
    "curious": {"browOuterUpLeft": 0.7, "browOuterUpRight": 0.05},
}


def obs(shapes):
    return FaceObservation(0.5, 0.5, 0.3, 0.3, blendshapes={**NEUTRAL, **shapes})


def feed(r, t, shapes, seconds, dt=1 / 30):
    out = []
    end = t + seconds
    while t < end:
        out += r.update(Percept(t, [obs(shapes)]))
        t += dt
    return out, t


class EmotionScoresTest(unittest.TestCase):
    def test_each_face_wins_its_emotion(self):
        for name, shapes in FACES.items():
            scores = emotion_scores(shapes)
            self.assertEqual(max(scores, key=scores.get), name, (name, scores))

    def test_neutral_is_low(self):
        self.assertTrue(all(v < 0.2 for v in emotion_scores({}).values()))

    def test_baseline_removes_resting_face(self):
        b = Baseline(warmup_s=0.5)
        resting = {"browDownLeft": 0.4, "browDownRight": 0.4}
        for _ in range(60):
            b.learn(resting, 1 / 30)
        self.assertLess(emotion_scores(b.correct(resting))["angry"], 0.1)
        frown = {"browDownLeft": 0.9, "browDownRight": 0.9}
        self.assertGreater(emotion_scores(b.correct(frown))["angry"], 0.5)


class EmotionResponseTest(unittest.TestCase):
    def make(self, policy=MIRROR):
        return EmotionResponse(EmotionConfig(policy=policy), rng=random.Random(1))

    def test_mirrors_every_emotion_then_back_to_neutral(self):
        for name, shapes in FACES.items():
            r = self.make()
            _, t = feed(r, 0.0, {}, 3.0)  # learn the resting face
            out, t = feed(r, t, shapes, 2.0)
            self.assertEqual(r.current, name, (name, r.scores))
            self.assertEqual(out[0].name, MIRROR[name][0].expression)
            out, t = feed(r, t, {}, 2.0)
            self.assertIsNone(r.current)
            self.assertEqual(out[-1], SetExpression("neutral"))

    def test_short_expression_is_ignored(self):
        r = self.make()
        _, t = feed(r, 0.0, {}, 3.0)
        out, _ = feed(r, t, FACES["sleepy"], 0.3)  # a quick open mouth is not a yawn
        self.assertEqual(out, [])

    def test_playful_never_gets_angry_and_sometimes_gestures(self):
        gestures, expressions = set(), set()
        for seed in range(30):
            r = EmotionResponse(EmotionConfig(policy=PLAYFUL), rng=random.Random(seed))
            _, t = feed(r, 0.0, {}, 3.0)
            out, _ = feed(r, t, FACES["angry"], 2.0)
            expressions |= {c.name for c in out if isinstance(c, SetExpression)}
            gestures |= {c.name for c in out if isinstance(c, Gesture)}
        self.assertNotIn("angry", expressions)
        self.assertTrue(gestures)

    def test_policy_covers_every_emotion(self):
        for policy in (MIRROR, PLAYFUL):
            self.assertEqual(set(policy), set(EMOTIONS))
            for reactions in policy.values():
                self.assertTrue(all(isinstance(x, Reaction) for x in reactions))


if __name__ == "__main__":
    unittest.main()
