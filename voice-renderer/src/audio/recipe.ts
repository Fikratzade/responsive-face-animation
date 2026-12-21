/**
 * A sound is described as data: a few short "tones" on a timeline.
 * No audio files: the synth (synth.ts) builds each tone from an oscillator,
 * a pitch path, an optional filter and vibrato, and a volume envelope.
 */

export interface Tone {
  /** Start, in seconds from the start of the sound. */
  at: number;
  /** Length in seconds, attack and release included. */
  dur: number;
  /** Oscillator shape. sine = soft, triangle = a bit woody, square/sawtooth = buzzy (filter them). */
  wave: OscillatorType;
  /**
   * Pitch path in Hz. One number holds a pitch; several numbers glide through
   * them, evenly spaced over the tone (exponential glides, which sound natural).
   */
  freq: number[];
  /** Peak volume 0..1 (before master volume). Default 0.5. */
  gain?: number;
  /** Seconds to fade in. Default 0.008 (fast, but no click). */
  attack?: number;
  /** Seconds to fade out at the end. Default 0.06. Long releases sound like a sigh. */
  release?: number;
  /** Optional low-pass cut-off in Hz, to soften buzzy waves. */
  lowpass?: number;
  /**
   * Pitch wobble: rate in Hz, depth in cents (100 cents = one semitone).
   * shape 'square' jumps between two pitches instead: a robotic "dee-dee-dee" trill.
   */
  vibrato?: { rate: number; depth: number; shape?: 'sine' | 'square' | 'triangle' };
  /**
   * FM synthesis, the "electronic" part of the robot timbre: a second oscillator at
   * ratio x the pitch wobbles the pitch very fast. index 0.2 = a little buzz,
   * 1+ = metallic. Whole-number ratios sound warm, odd ones (1.41, 0.5) robotic.
   */
  fm?: { ratio: number; index: number };
}

export interface SoundRecipe {
  /** Shown in the test page. */
  label: string;
  tones: Tone[];
}

/** Length of a recipe in seconds. */
export function recipeDuration(recipe: SoundRecipe): number {
  return recipe.tones.reduce((end, t) => Math.max(end, t.at + t.dur), 0);
}

/**
 * Builds a phrase of notes played one after another, e.g. a "beep-boop-bee" chatter.
 * Each note is [pitch path, length]; `gap` is the silence between notes. Shared options apply to every note.
 */
export function phrase(
  start: number,
  notes: Array<[number[], number]>,
  shared: Omit<Tone, 'at' | 'dur' | 'freq'>,
  gap = 0.02,
): Tone[] {
  let at = start;
  return notes.map(([freq, dur]) => {
    const tone: Tone = { ...shared, at, dur, freq };
    at += dur + gap;
    return tone;
  });
}
