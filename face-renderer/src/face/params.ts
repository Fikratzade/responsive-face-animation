import type { ExpressionName } from '../protocol.ts';

/**
 * The "shape" of the face as plain numbers. An expression is not a drawing,
 * it is just a set of these values, so blending happy -> sad is a smooth
 * interpolation of every number at once.
 */
export interface ShapeParams {
  /** Upper eyelid coverage, 0 = wide open, 1 = closed. */
  upperLid: number;
  /** Upper lid slant. +1 = sad (outer corners droop), -1 = angry (inner corners low). */
  lidTilt: number;
  /** Lower eyelid coverage from below, 0..1. */
  lowerLid: number;
  /** How much the lower lid bulges upward in the middle: gives "^ ^" smiling eyes. */
  lowerLidCurve: number;
  /** Overall eye size multiplier (surprised = bigger). */
  eyeScale: number;
  /** Iris/pupil size multiplier (big = cute/pleading, small = shocked/angry). */
  pupilSize: number;
  /** Eyebrow height, -1 (low) .. 1 (raised). */
  browRaise: number;
  /** Eyebrow slant, same sign convention as lidTilt. */
  browTilt: number;
  /** One brow up, the other down (curious/sceptical), -1..1. */
  browAsym: number;
  /** -1 = frown, 0 = flat, 1 = big smile. */
  mouthCurve: number;
  /** 0 = closed line, 1 = wide open. */
  mouthOpen: number;
  /** Mouth width multiplier. */
  mouthWidth: number;
  /** Pink cheeks, 0..1. */
  blush: number;
  /** Head roll in radians (positive = clockwise). */
  headTilt: number;
  /** Bias added to the gaze, e.g. sad eyes look slightly down. */
  gazeBiasY: number;
}

export type ShapeKey = keyof ShapeParams;

export const NEUTRAL: ShapeParams = {
  upperLid: 0.04,
  lidTilt: 0,
  lowerLid: 0.04,
  lowerLidCurve: 0,
  eyeScale: 1,
  pupilSize: 1,
  browRaise: 0,
  browTilt: 0,
  browAsym: 0,
  mouthCurve: 0.25,
  mouthOpen: 0,
  mouthWidth: 1,
  blush: 0.15,
  headTilt: 0,
  gazeBiasY: 0,
};

/** Each expression only lists what differs from neutral. */
const PRESETS: Record<ExpressionName, Partial<ShapeParams>> = {
  neutral: {},
  happy: {
    upperLid: 0.02,
    lowerLid: 0.4,
    lowerLidCurve: 1,
    pupilSize: 1.05,
    browRaise: 0.45,
    mouthCurve: 1,
    mouthOpen: 0.35,
    mouthWidth: 1.25,
    blush: 0.85,
  },
  sad: {
    upperLid: 0.22,
    lidTilt: 0.85,
    lowerLid: 0.08,
    pupilSize: 1.18,
    browRaise: 0.15,
    browTilt: 1,
    mouthCurve: -0.85,
    mouthWidth: 0.8,
    blush: 0.05,
    headTilt: -0.06,
    gazeBiasY: 0.35,
  },
  surprised: {
    upperLid: 0,
    lowerLid: 0,
    eyeScale: 1.2,
    pupilSize: 0.78,
    browRaise: 1,
    mouthCurve: 0,
    mouthOpen: 0.8,
    mouthWidth: 0.42,
    blush: 0.1,
  },
  angry: {
    upperLid: 0.3,
    lidTilt: -0.9,
    lowerLid: 0.12,
    pupilSize: 0.85,
    browRaise: -0.45,
    browTilt: -1,
    mouthCurve: -0.45,
    mouthWidth: 0.9,
    blush: 0,
  },
  sleepy: {
    upperLid: 0.55,
    lidTilt: 0.2,
    lowerLid: 0.12,
    pupilSize: 1.05,
    browRaise: -0.25,
    mouthCurve: 0.1,
    mouthOpen: 0.06,
    mouthWidth: 0.55,
    blush: 0.25,
    headTilt: 0.1,
    gazeBiasY: 0.3,
  },
  curious: {
    upperLid: 0.02,
    eyeScale: 1.06,
    pupilSize: 1.12,
    browRaise: 0.35,
    browAsym: 0.7,
    mouthCurve: 0.15,
    mouthOpen: 0.12,
    mouthWidth: 0.55,
    headTilt: 0.16,
  },
};

/** Expression scaled by intensity: 0 = neutral, 1 = full preset. */
export function expressionShape(name: ExpressionName, intensity = 1): ShapeParams {
  const preset = PRESETS[name];
  const out = { ...NEUTRAL };
  for (const key of Object.keys(NEUTRAL) as ShapeKey[]) {
    const target = preset[key] ?? NEUTRAL[key];
    out[key] = NEUTRAL[key] + (target - NEUTRAL[key]) * intensity;
  }
  return out;
}

/**
 * How each value moves: [frequency Hz, damping ratio]. Slower values (blush,
 * head) make the face feel heavy and calm; a damping slightly below 1 on the
 * eye and mouth size gives a gentle, squishy settle instead of a mechanical stop.
 */
export const SPRING_TUNING: Record<ShapeKey, [number, number]> = {
  upperLid: [2.2, 1],
  lidTilt: [1.8, 1],
  lowerLid: [2.0, 1],
  lowerLidCurve: [2.0, 1],
  eyeScale: [2.2, 0.62],
  pupilSize: [1.4, 0.9],
  browRaise: [2.0, 0.8],
  browTilt: [1.8, 1],
  browAsym: [1.6, 0.9],
  mouthCurve: [1.8, 0.85],
  mouthOpen: [2.4, 0.8],
  mouthWidth: [2.0, 0.65],
  blush: [0.7, 1],
  headTilt: [1.1, 0.75],
  gazeBiasY: [1.2, 1],
};
