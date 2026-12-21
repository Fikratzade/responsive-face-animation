import type { ExpressionName, GestureName } from '../protocol.ts';
import type { SoundRecipe } from './recipe.ts';

/**
 * The robot's sound vocabulary. Tune the sounds here: it is all just numbers.
 *
 * Style rules that keep it cute: mostly sine and triangle, high-ish pitches,
 * quick glides, everything under a second. Buzzy waves (square) are always
 * low-passed so even "grumpy" stays soft.
 *
 * Handy pitches (Hz): C5 523, D5 587, E5 659, G5 784, A5 880, C6 1047, E6 1319, G6 1568.
 */
export const SOUNDS = {
  // ---- emotions -------------------------------------------------------------
  happy: {
    label: 'happy chirp',
    tones: [
      { at: 0, dur: 0.08, wave: 'sine', freq: [880, 1175], gain: 0.45 },
      { at: 0.09, dur: 0.16, wave: 'sine', freq: [1175, 1760], gain: 0.5, vibrato: { rate: 14, depth: 25 } },
      { at: 0.09, dur: 0.16, wave: 'triangle', freq: [587, 880], gain: 0.15 },
    ],
  },
  surprised: {
    label: 'surprised boop?',
    tones: [
      { at: 0, dur: 0.07, wave: 'sine', freq: [620], gain: 0.4 },
      { at: 0.08, dur: 0.2, wave: 'sine', freq: [420, 1500], gain: 0.5 },
    ],
  },
  sad: {
    label: 'sad aww',
    tones: [
      { at: 0, dur: 0.12, wave: 'triangle', freq: [740, 700], gain: 0.35 },
      { at: 0.13, dur: 0.5, wave: 'triangle', freq: [700, 620, 400], gain: 0.4, attack: 0.04,
        vibrato: { rate: 6, depth: 35 } },
    ],
  },
  angry: {
    label: 'grumpy hmph',
    tones: [
      { at: 0, dur: 0.12, wave: 'square', freq: [240, 200], gain: 0.3, lowpass: 900,
        vibrato: { rate: 28, depth: 60 } },
      { at: 0.15, dur: 0.18, wave: 'square', freq: [220, 150], gain: 0.32, lowpass: 800,
        vibrato: { rate: 28, depth: 60 } },
    ],
  },
  sleepy: {
    label: 'sleepy yawn',
    tones: [
      { at: 0, dur: 0.6, wave: 'sine', freq: [480, 680, 320], gain: 0.3, attack: 0.08,
        vibrato: { rate: 4, depth: 20 } },
      { at: 0.62, dur: 0.28, wave: 'sine', freq: [300, 240], gain: 0.2, attack: 0.05 },
    ],
  },
  curious: {
    label: 'curious hm?',
    tones: [
      { at: 0, dur: 0.12, wave: 'triangle', freq: [540, 520], gain: 0.35 },
      { at: 0.14, dur: 0.18, wave: 'sine', freq: [600, 960], gain: 0.45 },
    ],
  },

  // ---- gestures -------------------------------------------------------------
  nod: {
    label: 'uh-huh',
    tones: [
      { at: 0, dur: 0.08, wave: 'sine', freq: [440, 420], gain: 0.35 },
      { at: 0.12, dur: 0.12, wave: 'sine', freq: [587, 660], gain: 0.4 },
    ],
  },
  shake: {
    label: 'uh-uh',
    tones: [
      { at: 0, dur: 0.09, wave: 'triangle', freq: [560, 520], gain: 0.38 },
      { at: 0.14, dur: 0.13, wave: 'triangle', freq: [420, 350], gain: 0.38 },
    ],
  },
  tilt: {
    label: 'hmmm',
    tones: [
      { at: 0, dur: 0.28, wave: 'triangle', freq: [500, 570, 530], gain: 0.32, attack: 0.03,
        vibrato: { rate: 5, depth: 30 } },
    ],
  },
  bounce: {
    label: 'boing',
    tones: [
      { at: 0, dur: 0.07, wave: 'sine', freq: [300, 900], gain: 0.45 },
      { at: 0.07, dur: 0.24, wave: 'sine', freq: [900, 600], gain: 0.4, vibrato: { rate: 13, depth: 90 } },
    ],
  },
  wink: {
    label: 'ting!',
    tones: [
      { at: 0, dur: 0.05, wave: 'sine', freq: [1568], gain: 0.25 },
      { at: 0.05, dur: 0.16, wave: 'sine', freq: [2093], gain: 0.3 },
    ],
  },
  look_around: {
    label: 'beep boop beep',
    tones: [
      { at: 0, dur: 0.06, wave: 'square', freq: [700], gain: 0.18, lowpass: 2400 },
      { at: 0.12, dur: 0.06, wave: 'square', freq: [940], gain: 0.18, lowpass: 2400 },
      { at: 0.24, dur: 0.08, wave: 'square', freq: [820, 780], gain: 0.18, lowpass: 2400 },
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
