import { EXPRESSION_SOUND, GESTURE_SOUND, type SoundId } from '../audio/sounds.ts';
import type { ExpressionName, VoiceCommand } from '../protocol.ts';

/** Anything that can make a sound. The real one wraps the Synth; tests use a fake. */
export interface SoundPlayer {
  /** Starts the sound now and returns its length in milliseconds. */
  play(id: SoundId, intensity: number): number;
}

export interface VoiceConfig {
  /** Silence between two sounds, ms. */
  gapMs: number;
  /** Sounds waiting to play at most; more are dropped (the robot doesn't ramble). */
  maxQueue: number;
  /** A waiting sound older than this is dropped: it would answer something long gone. */
  maxWaitMs: number;
  /** The same sound is not repeated within this time. */
  repeatCooldownMs: number;
}

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  gapMs: 120,
  maxQueue: 2,
  maxWaitMs: 2000,
  repeatCooldownMs: 2500,
};

export type VoiceEvent =
  | { kind: 'play'; id: SoundId; cause: string }
  | { kind: 'skip'; id: SoundId; reason: string };

interface Pending {
  id: SoundId;
  intensity: number;
  queuedAt: number;
  cause: string;
}

/**
 * Decides WHAT to say and WHEN. Pure logic: time comes in as an argument and
 * sound goes out through a SoundPlayer, so it is unit-tested without audio.
 *
 * Rules:
 *  - an expression makes a sound only when it CHANGES (the brain re-sends the
 *    same expression with new intensities; those stay quiet)
 *  - gestures always ask for their sound
 *  - one sound at a time; a short queue; stale or repeated sounds are dropped
 *  - gaze, idle and blink are silent (they happen all the time)
 */
export class VoiceController {
  muted = false;
  private expression: ExpressionName = 'neutral';
  private queue: Pending[] = [];
  private busyUntil = 0;
  private lastPlayed = new Map<SoundId, number>();

  constructor(
    private player: SoundPlayer,
    private cfg: VoiceConfig = DEFAULT_VOICE_CONFIG,
    private onEvent: (e: VoiceEvent) => void = () => {},
  ) {}

  handle(cmd: VoiceCommand, now: number): void {
    switch (cmd.type) {
      case 'expression': {
        if (cmd.name === this.expression) break;
        this.expression = cmd.name;
        const id = EXPRESSION_SOUND[cmd.name];
        if (id) this.enqueue(id, cmd.intensity, now, `expression ${cmd.name}`);
        break;
      }
      case 'gesture': {
        const id = GESTURE_SOUND[cmd.name];
        if (id) this.enqueue(id, 1, now, `gesture ${cmd.name}`);
        break;
      }
      case 'reset':
        this.expression = 'neutral';
        this.queue = [];
        break;
      case 'blink':
        break;
    }
    this.tick(now);
  }

  /** Play a sound directly (test buttons), skipping the rules but not the queue. */
  say(id: SoundId, now: number): void {
    this.queue.push({ id, intensity: 1, queuedAt: now, cause: 'test' });
    this.tick(now);
  }

  /** Call regularly (e.g. every 50 ms) so queued sounds start when the voice is free. */
  tick(now: number): void {
    while (this.queue.length > 0 && now >= this.busyUntil) {
      const next = this.queue.shift()!;
      if (now - next.queuedAt > this.cfg.maxWaitMs) {
        this.onEvent({ kind: 'skip', id: next.id, reason: 'waited too long' });
        continue;
      }
      if (this.muted) {
        this.onEvent({ kind: 'skip', id: next.id, reason: 'muted' });
        continue;
      }
      const ms = this.player.play(next.id, next.intensity);
      this.busyUntil = now + ms + this.cfg.gapMs;
      this.lastPlayed.set(next.id, now);
      this.onEvent({ kind: 'play', id: next.id, cause: next.cause });
    }
  }

  private enqueue(id: SoundId, intensity: number, now: number, cause: string): void {
    const last = this.lastPlayed.get(id);
    if (last !== undefined && now - last < this.cfg.repeatCooldownMs) {
      this.onEvent({ kind: 'skip', id, reason: 'said it just now' });
      return;
    }
    if (this.queue.some((p) => p.id === id)) return; // already waiting
    if (this.queue.length >= this.cfg.maxQueue) {
      this.onEvent({ kind: 'skip', id, reason: 'too much at once' });
      return;
    }
    this.queue.push({ id, intensity, queuedAt: now, cause });
  }
}
