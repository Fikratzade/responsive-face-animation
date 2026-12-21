/**
 * The part of the face command protocol (v1) that the voice listens to.
 *
 * The full protocol is defined by the face (face-renderer/src/protocol.ts) and
 * documented in face-renderer/README.md. The voice is a listener on the same
 * relay, so it is tolerant: messages it has no sound for (gaze, idle, ...) or
 * doesn't understand are simply ignored, never treated as errors. This keeps
 * the two renderers independent: the face can grow new commands without
 * breaking the voice, and the other way round.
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

/** What the voice reacts to. */
export type VoiceCommand =
  | { type: 'expression'; name: ExpressionName; intensity: number }
  | { type: 'gesture'; name: GestureName }
  | { type: 'blink' }
  | { type: 'reset' };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Returns the command, or null for anything the voice doesn't care about. */
export function parseVoiceCommand(input: unknown): VoiceCommand | null {
  let msg: unknown = input;
  if (typeof input === 'string') {
    try {
      msg = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (typeof msg !== 'object' || msg === null) return null;
  const m = msg as Record<string, unknown>;

  switch (m.type) {
    case 'expression':
      if (!EXPRESSIONS.includes(m.name as ExpressionName)) return null;
      return {
        type: 'expression',
        name: m.name as ExpressionName,
        intensity: isNum(m.intensity) ? Math.min(1, Math.max(0, m.intensity)) : 1,
      };
    case 'gesture':
      if (!GESTURES.includes(m.name as GestureName)) return null;
      return { type: 'gesture', name: m.name as GestureName };
    case 'blink':
      return { type: 'blink' };
    case 'reset':
      return { type: 'reset' };
    default:
      return null;
  }
}
