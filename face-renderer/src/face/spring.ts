/**
 * A damped spring: the heart of the "never instant" feel.
 *
 * Every animated number on the face is a Spring. Commands only move the
 * spring's *target*; each frame the value accelerates toward the target and
 * decelerates as it arrives, so motion always eases in and out.
 *
 *   frequency (Hz): how fast it responds. ~1.5 = slow and soft, ~5 = snappy (eye saccades).
 *   damping (ratio): 1 = critically damped (fastest with no overshoot),
 *                    <1 = a tiny overshoot/wobble, which reads as "squishy" and cute.
 *
 * Integration uses small fixed sub-steps (semi-implicit Euler), so the result is
 * the same at 30, 60 or 144 fps, which matters on a Raspberry Pi.
 */
export class Spring {
  value: number;
  target: number;
  velocity = 0;
  private omega: number;
  private zeta: number;

  constructor(initial: number, frequency: number, damping = 1) {
    this.value = initial;
    this.target = initial;
    this.omega = 2 * Math.PI * frequency;
    this.zeta = damping;
  }

  update(dt: number): number {
    const STEP = 1 / 240;
    let remaining = dt;
    while (remaining > 0) {
      const h = Math.min(STEP, remaining);
      const accel =
        this.omega * this.omega * (this.target - this.value) - 2 * this.zeta * this.omega * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
      remaining -= h;
    }
    return this.value;
  }

  /** Jump without animating (only used at start-up). */
  snap(v: number): void {
    this.value = this.target = v;
    this.velocity = 0;
  }
}

/** Ease helpers for time-based animations (blinks, gestures). */
export const smoothstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
