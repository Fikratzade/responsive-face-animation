import type { Command, ExpressionName, GestureName } from '../protocol.ts';
import { NEUTRAL, SPRING_TUNING, expressionShape, type ShapeKey, type ShapeParams } from './params.ts';
import { Spring, clamp, rand, smoothstep } from './spring.ts';

/** Everything the renderer needs for one frame. Head offsets are fractions of face size. */
export interface FaceFrame extends ShapeParams {
  gazeX: number;
  gazeY: number;
  /** 0 = open, 1 = fully closed, per eye (left/right as seen on screen). */
  blinkL: number;
  blinkR: number;
  headX: number;
  headY: number;
  /** Vertical stretch (+) / squash (-) of the whole face, e.g. while bouncing. */
  stretch: number;
}

/** Additive offsets a gesture contributes at a given moment. */
type GestureOffsets = Partial<Pick<FaceFrame, 'headX' | 'headY' | 'headTilt' | 'gazeX' | 'gazeY' | 'stretch' | 'mouthCurve' | 'browRaise'>>;

interface GestureDef {
  duration: number;
  /** p goes 0 -> 1 over the gesture; every curve starts and ends at 0, so nothing ever jumps. */
  offsets: (p: number) => GestureOffsets;
  onStart?: (c: FaceController) => void;
}

const bell = (p: number) => Math.sin(Math.PI * p); // 0 -> 1 -> 0
const plateau = (p: number, rise = 0.25, fall = 0.3) =>
  smoothstep(p / rise) * (1 - smoothstep((p - (1 - fall)) / fall)); // ease in, hold, ease out
const TAU = Math.PI * 2;

const GESTURE_DEFS: Record<GestureName, GestureDef> = {
  nod: {
    duration: 1.1,
    offsets: (p) => {
      const w = Math.sin(TAU * 2 * p) * bell(p);
      return { headY: 0.045 * w, gazeY: -0.12 * w };
    },
  },
  shake: {
    duration: 1.25,
    offsets: (p) => {
      const w = Math.sin(TAU * 2.5 * p) * bell(p);
      return { headX: 0.05 * w, gazeX: -0.25 * w };
    },
  },
  tilt: {
    duration: 1.8,
    offsets: (p) => ({ headTilt: 0.2 * plateau(p), browRaise: 0.3 * plateau(p) }),
  },
  bounce: {
    duration: 0.95,
    offsets: (p) => {
      const hop = Math.abs(Math.sin(TAU * p)) * bell(p);
      return { headY: -0.05 * hop, stretch: 0.04 * hop, mouthCurve: 0.35 * bell(p) };
    },
  },
  wink: {
    duration: 0.8,
    onStart: (c) => c.blink('right', 0.28, 1.4),
    offsets: (p) => ({ headTilt: 0.07 * plateau(p), mouthCurve: 0.4 * plateau(p) }),
  },
  look_around: {
    duration: 2.6,
    offsets: (p) => {
      const env = plateau(p, 0.15, 0.2);
      return {
        gazeX: 0.85 * Math.sin(TAU * p) * env,
        gazeY: -0.25 * Math.sin(TAU * 2 * p) * env,
        headX: 0.03 * Math.sin(TAU * p) * env,
      };
    },
  },
};

interface ActiveBlink {
  start: number;
  eyes: 'both' | 'left' | 'right';
  hold: number;
  /** 1 = normal speed, >1 = slower (sleepy, wink). */
  slow: number;
}

/**
 * Owns the face's state. Commands set TARGETS; `update(dt)` advances springs,
 * the idle "alive" layer, blinks and gestures, and returns the frame to draw.
 */
export class FaceController {
  private time = 0;
  private shape = {} as Record<ShapeKey, Spring>;
  private expression: ExpressionName = 'neutral';

  // Gaze: eyes are quick (saccades), the head follows them slowly.
  private gazeX = new Spring(0, 4.5, 1);
  private gazeY = new Spring(0, 4.5, 1);
  private headX = new Spring(0, 0.9, 0.9);
  private headY = new Spring(0, 0.9, 0.9);
  private gazeTarget = { x: 0, y: 0 };
  private commandGazeUntil = 0; // while time < this, the command's gaze wins over idle wandering

  // Idle "alive" layer.
  idleEnabled = true;
  private nextWanderAt = 1.5;
  private wander = { x: 0, y: 0 };
  private nextMicroAt = 0.5;
  private micro = { x: 0, y: 0 };
  private nextBlinkAt = rand(1.5, 3.5);

  private blinks: ActiveBlink[] = [];
  private gestures: { def: GestureDef; start: number }[] = [];

  constructor() {
    for (const key of Object.keys(NEUTRAL) as ShapeKey[]) {
      const [freq, damping] = SPRING_TUNING[key];
      this.shape[key] = new Spring(NEUTRAL[key], freq, damping);
    }
  }

  get currentExpression(): ExpressionName {
    return this.expression;
  }

  apply(cmd: Command): void {
    switch (cmd.type) {
      case 'expression':
        this.setExpression(cmd.name, cmd.intensity ?? 1);
        break;
      case 'gaze':
        this.lookAt(cmd.x, cmd.y, cmd.holdMs ?? 3000);
        break;
      case 'gaze_release':
        this.commandGazeUntil = 0;
        break;
      case 'blink':
        this.blink('both');
        break;
      case 'gesture': {
        const def = GESTURE_DEFS[cmd.name];
        this.gestures.push({ def, start: this.time });
        def.onStart?.(this);
        break;
      }
      case 'idle':
        this.idleEnabled = cmd.enabled;
        break;
      case 'reset':
        this.setExpression('neutral', 1);
        this.commandGazeUntil = 0;
        this.gestures = [];
        break;
    }
  }

  private setExpression(name: ExpressionName, intensity: number): void {
    const changed = name !== this.expression;
    this.expression = name;
    const shape = expressionShape(name, intensity);
    for (const key of Object.keys(shape) as ShapeKey[]) this.shape[key].target = shape[key];
    // A blink during a change of expression masks the transition, as people do.
    if (changed && Math.random() < 0.4) this.blink('both');
  }

  private lookAt(x: number, y: number, holdMs: number): void {
    this.maybeBlinkOnJump(x, y);
    this.gazeTarget = { x, y };
    this.commandGazeUntil = this.time + holdMs / 1000;
  }

  /** Big eye movements often come with a blink in humans; it makes jumps feel natural. */
  private maybeBlinkOnJump(x: number, y: number): void {
    const jump = Math.hypot(x - this.gazeTarget.x, y - this.gazeTarget.y);
    if (jump > 0.7 && Math.random() < 0.35) this.blink('both');
  }

  blink(eyes: ActiveBlink['eyes'] = 'both', hold = 0.03, slow = 1): void {
    if (this.expression === 'sleepy') slow *= 1.7;
    this.blinks.push({ start: this.time, eyes, hold, slow });
  }

  /** 0..1 closure of one blink at the current time. */
  private blinkAmount(b: ActiveBlink): number {
    const close = 0.075 * b.slow;
    const open = 0.15 * b.slow;
    const t = this.time - b.start;
    if (t < close) return smoothstep(t / close);
    if (t < close + b.hold) return 1;
    return 1 - smoothstep((t - close - b.hold) / open);
  }

  private updateIdle(): void {
    const t = this.time;
    if (t >= this.nextBlinkAt) {
      this.blink('both');
      if (Math.random() < 0.15) {
        // occasional double blink
        this.blinks.push({ start: t + 0.3, eyes: 'both', hold: 0.02, slow: 1 });
      }
      const sleepy = this.expression === 'sleepy';
      this.nextBlinkAt = t + (sleepy ? rand(1.5, 3.5) : rand(2.2, 5.5));
    }
    if (t >= this.nextWanderAt) {
      // Idle wandering: drift to a nearby point, often back toward the centre.
      const home = Math.random() < 0.4;
      const next = home ? { x: rand(-0.1, 0.1), y: rand(-0.08, 0.08) } : { x: rand(-0.55, 0.55), y: rand(-0.3, 0.3) };
      if (t >= this.commandGazeUntil) this.maybeBlinkOnJump(next.x, next.y);
      this.wander = next;
      this.nextWanderAt = t + rand(1.2, 4);
    }
    if (t >= this.nextMicroAt) {
      // Micro-saccades: tiny jitters that stop the eyes from looking "painted on".
      this.micro = { x: rand(-0.04, 0.04), y: rand(-0.03, 0.03) };
      this.nextMicroAt = t + rand(0.25, 1.1);
    }
  }

  update(dt: number): FaceFrame {
    dt = Math.min(dt, 0.1); // after a tab switch, don't jump
    this.time += dt;
    const t = this.time;

    if (this.idleEnabled) this.updateIdle();
    else this.micro = { x: 0, y: 0 };

    // ---- gaze ---------------------------------------------------------
    const commanded = t < this.commandGazeUntil;
    if (!commanded && this.idleEnabled) this.gazeTarget = this.wander;
    const gx = this.gazeTarget.x + this.micro.x;
    const gy = this.gazeTarget.y + this.micro.y;
    this.gazeX.target = gx;
    this.gazeY.target = gy;
    this.headX.target = gx * 0.035;
    this.headY.target = gy * 0.025;

    // ---- springs ------------------------------------------------------
    const f = {} as FaceFrame;
    for (const key of Object.keys(this.shape) as ShapeKey[]) f[key] = this.shape[key].update(dt);
    f.gazeX = this.gazeX.update(dt);
    f.gazeY = this.gazeY.update(dt) + f.gazeBiasY;
    f.headX = this.headX.update(dt);
    f.headY = this.headY.update(dt);
    f.stretch = 0;

    // ---- breathing and sway (slow, overlapping sines never repeat visibly) ----
    if (this.idleEnabled) {
      const breath = Math.sin((TAU * t) / 4.2);
      f.headY += breath * 0.006;
      f.stretch += breath * 0.006;
      f.headX += (Math.sin(t * 0.37) + Math.sin(t * 0.61 + 1.3)) * 0.004;
      f.headTilt += (Math.sin(t * 0.29) + Math.sin(t * 0.47 + 0.7)) * 0.008;
    }

    // ---- gestures (additive, time-based) ------------------------------
    this.gestures = this.gestures.filter((g) => t - g.start < g.def.duration);
    for (const g of this.gestures) {
      const offsets = g.def.offsets((t - g.start) / g.def.duration);
      for (const [k, v] of Object.entries(offsets) as [keyof GestureOffsets, number][]) f[k] += v;
    }

    // ---- blinks -------------------------------------------------------
    this.blinks = this.blinks.filter((b) => t - b.start < (0.225 * b.slow + b.hold) || t < b.start);
    f.blinkL = 0;
    f.blinkR = 0;
    for (const b of this.blinks) {
      if (t < b.start) continue;
      const a = this.blinkAmount(b);
      if (b.eyes !== 'right') f.blinkL = Math.max(f.blinkL, a);
      if (b.eyes !== 'left') f.blinkR = Math.max(f.blinkR, a);
    }

    f.gazeX = clamp(f.gazeX, -1.2, 1.2);
    f.gazeY = clamp(f.gazeY, -1.2, 1.2);
    return f;
  }
}
