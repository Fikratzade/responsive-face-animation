import type { ExpressionName, GestureName } from '../protocol.ts';
import { phrase, type SoundRecipe, type Tone } from './recipe.ts';

/**
 * The robot's sound vocabulary. Tune the sounds here: it is all just numbers.
 *
 * Each sound is a little robot "phrase" of half a second to a second: a few quick
 * beeps that tell the emotion by their melody, usually ending in one longer,
 * expressive note (a squeal, a sigh, a question). What makes it sound robotic:
 *  - FM (a fast pitch wobble) gives the electronic, slightly metallic tone
 *  - square vibrato makes the "dee-dee-dee" trills
 *  - quick pitch glides between notes, like a little synthesizer talking
 * Rising melodies read as happy or questioning, falling ones as sad or "no".
 *
 * Handy pitches (Hz): C5 523, D5 587, E5 659, G5 784, A5 880, B5 988,
 *                     C6 1047, D6 1175, E6 1319, G6 1568, C7 2093.
 */

// Timbres, shared by several sounds.
const BRIGHT: Omit<Tone, 'at' | 'dur' | 'freq'> = { wave: 'sine', gain: 0.55, fm: { ratio: 2, index: 0.35 } };
const ROBOT: Omit<Tone, 'at' | 'dur' | 'freq'> = { wave: 'sine', gain: 0.55, fm: { ratio: 1.41, index: 0.5 } };
const SOFT: Omit<Tone, 'at' | 'dur' | 'freq'> = { wave: 'triangle', gain: 0.6, fm: { ratio: 1, index: 0.25 } };
const GRUMBLE: Omit<Tone, 'at' | 'dur' | 'freq'> = {
  wave: 'square', gain: 0.45, lowpass: 1400, fm: { ratio: 0.5, index: 0.6 } };
const BLEEP: Omit<Tone, 'at' | 'dur' | 'freq'> = { wave: 'square', gain: 0.3, lowpass: 3000 };

export const SOUNDS = {
  // ---- emotions -------------------------------------------------------------
  happy: {
    label: 'happy giggle',
    tones: [
      // bee-boo-bee-bee! climbing up...
      ...phrase(0, [[[784], 0.06], [[988], 0.06], [[1175], 0.06], [[1568], 0.07]], BRIGHT, 0.025),
      // ...into a giggly trill that swoops up
      { ...BRIGHT, at: 0.36, dur: 0.32, freq: [1319, 2093], gain: 0.6, release: 0.1,
        vibrato: { rate: 16, depth: 200, shape: 'square' } },
    ],
  },
  surprised: {
    label: 'surprised whoa!',
    tones: [
      { ...ROBOT, at: 0, dur: 0.06, freq: [500] },
      // whoooa: a big robotic sweep up...
      { ...ROBOT, at: 0.08, dur: 0.3, freq: [300, 2200], gain: 0.6 },
      // ...that holds with an excited wobble
      { ...BRIGHT, at: 0.38, dur: 0.22, freq: [2200, 2000], gain: 0.45, release: 0.12,
        vibrato: { rate: 22, depth: 120 } },
    ],
  },
  sad: {
    label: 'sad oh-nooo',
    tones: [
      { ...SOFT, at: 0, dur: 0.16, freq: [880, 830], release: 0.05 },
      { ...SOFT, at: 0.2, dur: 0.32, freq: [784, 660], vibrato: { rate: 6, depth: 50 } },
      // a long, wobbly sigh down
      { ...SOFT, at: 0.56, dur: 0.6, freq: [660, 520, 300], gain: 0.55, release: 0.3,
        vibrato: { rate: 5, depth: 70 } },
    ],
  },
  angry: {
    label: 'grumpy grumble',
    tones: [
      // brr-brr-brrrr: low buzzy grumbling...
      ...phrase(0, [[[260, 230], 0.1], [[300, 250], 0.1], [[240, 170], 0.22]], {
        ...GRUMBLE, vibrato: { rate: 30, depth: 90 } }, 0.04),
      // ...and a short "hmph!"
      { ...GRUMBLE, at: 0.55, dur: 0.14, freq: [200, 120], gain: 0.5 },
    ],
  },
  sleepy: {
    label: 'sleepy yaaawn',
    tones: [
      // a long yawn up and down...
      { ...SOFT, at: 0, dur: 0.85, freq: [380, 720, 260], gain: 0.55, attack: 0.1, release: 0.25,
        vibrato: { rate: 4, depth: 35 } },
      // ...then dozing off: beep... boop...
      { ...SOFT, at: 1.0, dur: 0.14, freq: [330], gain: 0.35 },
      { ...SOFT, at: 1.25, dur: 0.24, freq: [262, 220], gain: 0.3, release: 0.15 },
    ],
  },
  curious: {
    label: 'curious bee-boo-bee?',
    tones: [
      ...phrase(0, [[[523], 0.08], [[659], 0.08], [[587], 0.08]], ROBOT, 0.04),
      // the question at the end: a rising "hmm?"
      { ...ROBOT, at: 0.38, dur: 0.28, freq: [620, 1400], gain: 0.6, release: 0.08 },
    ],
  },

  // ---- gestures -------------------------------------------------------------
  nod: {
    label: 'yes! boop-beep',
    tones: phrase(0, [[[523, 540], 0.1], [[784, 1047], 0.18]], BRIGHT, 0.05),
  },
  shake: {
    label: 'no-no-no',
    tones: phrase(0, [[[700, 650], 0.09], [[560, 520], 0.09], [[440, 330], 0.2]], {
      ...ROBOT, vibrato: { rate: 18, depth: 40 } }, 0.05),
  },
  tilt: {
    label: 'hmmm?',
    tones: [
      { ...SOFT, at: 0, dur: 0.5, freq: [480, 460, 700], attack: 0.04, release: 0.1,
        vibrato: { rate: 7, depth: 60 } },
    ],
  },
  bounce: {
    label: 'boi-oi-oing',
    tones: [
      { ...BRIGHT, at: 0, dur: 0.08, freq: [250, 1000], gain: 0.6 },
      { ...BRIGHT, at: 0.08, dur: 0.5, freq: [1000, 520], gain: 0.55, release: 0.2,
        vibrato: { rate: 10, depth: 160 } },
    ],
  },
  wink: {
    label: 'ti-ti-ting!',
    tones: [
      ...phrase(0, [[[1568], 0.05], [[2093], 0.05]], { wave: 'sine', gain: 0.4 }, 0.02),
      { wave: 'sine', at: 0.14, dur: 0.35, freq: [2637], gain: 0.45, release: 0.25,
        fm: { ratio: 3.5, index: 0.15 }, vibrato: { rate: 9, depth: 30 } },
    ],
  },
  look_around: {
    label: 'scanning beeps',
    tones: [
      ...phrase(0, [[[880], 0.05], [[1175], 0.05], [[990], 0.05], [[1320], 0.05], [[1047], 0.05],
                    [[1397], 0.05]], BLEEP, 0.035),
      { ...BLEEP, at: 0.53, dur: 0.18, freq: [1175, 1760], gain: 0.35, release: 0.08 },
    ],
  },
} satisfies Record<string, SoundRecipe>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

/** Which sound answers each expression. null = stay quiet (e.g. calming back to neutral). */
export const EXPRESSION_SOUND: Record<ExpressionName, SoundId | null> = {
  neutral: null,
  happy: 'happy',
  surprised: 'surprised',
  sad: 'sad',
  angry: 'angry',
  sleepy: 'sleepy',
  curious: 'curious',
};

/** Which sound goes with each one-shot gesture. */
export const GESTURE_SOUND: Record<GestureName, SoundId | null> = {
  nod: 'nod',
  shake: 'shake',
  tilt: 'tilt',
  bounce: 'bounce',
  wink: 'wink',
  look_around: 'look_around',
};
