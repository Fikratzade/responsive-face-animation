/**
 * Command protocol: the ONLY contract between the face and whatever drives it
 * (the test panel, the keyboard, the Python sender, and later the camera "brain").
 *
 * Every message is one JSON object with a "type" field. Unknown or malformed
 * messages are rejected by `parseCommand` and never reach the face.
 * See README.md, section "Command protocol", for the full reference.
 */

export const EXPRESSIONS = [
  'neutral',
  'happy',
  'sad',
  'surprised',
  'angry',
  'sleepy',
  'curious',
] as const;
export type ExpressionName = (typeof EXPRESSIONS)[number];

export const GESTURES = ['nod', 'shake', 'tilt', 'bounce', 'wink', 'look_around'] as const;
export type GestureName = (typeof GESTURES)[number];

export type Command =
  /** Blend toward an expression. intensity 0..1 (default 1) scales it from neutral. */
  | { type: 'expression'; name: ExpressionName; intensity?: number }
  /**
   * Look at a point. x: -1 (screen left) .. 1 (screen right), y: -1 (up) .. 1 (down).
   * The face keeps looking there for holdMs (default 3000), then returns to idle wandering.
   * A brain that streams gaze at ~10-30 Hz never hits the timeout.
   */
  | { type: 'gaze'; x: number; y: number; holdMs?: number }
  /** Release gaze control back to idle wandering immediately. */
  | { type: 'gaze_release' }
  /** A single natural blink. */
  | { type: 'blink' }
  /** A short, one-shot body-language animation layered on top of the expression. */
  | { type: 'gesture'; name: GestureName }
  /** Turn the autonomous "alive" layer (idle blinks, wandering, breathing) on or off. */
  | { type: 'idle'; enabled: boolean }
  /** Back to neutral, idle gaze, no running gestures. */
  | { type: 'reset' };

export type ParseResult = { ok: true; command: Command } | { ok: false; error: string };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validate an untrusted value (already JSON-decoded, or a raw JSON string). */
export function parseCommand(input: unknown): ParseResult {
  let msg: unknown = input;
  if (typeof input === 'string') {
    try {
      msg = JSON.parse(input);
    } catch {
      return { ok: false, error: 'not valid JSON' };
    }
  }
  if (typeof msg !== 'object' || msg === null) return { ok: false, error: 'not an object' };
  const m = msg as Record<string, unknown>;

  switch (m.type) {
    case 'expression': {
      if (!EXPRESSIONS.includes(m.name as ExpressionName)) {
        return { ok: false, error: `unknown expression "${String(m.name)}"` };
      }
      const intensity = isNum(m.intensity) ? clamp(m.intensity, 0, 1) : undefined;
      return { ok: true, command: { type: 'expression', name: m.name as ExpressionName, intensity } };
    }
    case 'gaze': {
      if (!isNum(m.x) || !isNum(m.y)) return { ok: false, error: 'gaze needs numeric x and y' };
      const holdMs = isNum(m.holdMs) ? Math.max(0, m.holdMs) : undefined;
      return { ok: true, command: { type: 'gaze', x: clamp(m.x, -1, 1), y: clamp(m.y, -1, 1), holdMs } };
    }
    case 'gaze_release':
      return { ok: true, command: { type: 'gaze_release' } };
    case 'blink':
      return { ok: true, command: { type: 'blink' } };
    case 'gesture': {
      if (!GESTURES.includes(m.name as GestureName)) {
        return { ok: false, error: `unknown gesture "${String(m.name)}"` };
      }
      return { ok: true, command: { type: 'gesture', name: m.name as GestureName } };
    }
    case 'idle':
      if (typeof m.enabled !== 'boolean') return { ok: false, error: 'idle needs boolean "enabled"' };
      return { ok: true, command: { type: 'idle', enabled: m.enabled } };
    case 'reset':
      return { ok: true, command: { type: 'reset' } };
    default:
      return { ok: false, error: `unknown type "${String(m.type)}"` };
  }
}
