import { SOUNDS } from '../audio/sounds.ts';
import { Synth } from '../audio/synth.ts';
import { RelayConnection, type ConnectionStatus } from '../net/connection.ts';
import { parseVoiceCommand } from '../protocol.ts';
import { VoiceController, type VoiceEvent } from './controller.ts';

export interface VoiceOptions {
  relayUrl: string;
  volume?: number;
  pitch?: number;
  onEvent?: (e: VoiceEvent) => void;
  onStatus?: (s: ConnectionStatus) => void;
}

/**
 * A complete, running voice: relay connection -> controller -> synth.
 * Used by the voice's own page (main.ts) and by embed.ts inside another page.
 */
export class Voice {
  readonly synth: Synth;
  readonly controller: VoiceController;
  private userMuted = false;

  constructor(opts: VoiceOptions) {
    this.synth = new Synth(opts.volume);
    if (opts.pitch) this.synth.pitch = opts.pitch;
    this.controller = new VoiceController(
      { play: (id, intensity) => this.synth.play(SOUNDS[id], { intensity }) * 1000 },
      undefined,
      opts.onEvent,
    );
    // Locked audio can't play: treat it as muted so nothing piles up for later.
    this.synth.ctx.addEventListener('statechange', () => this.updateMute());
    this.updateMute();

    new RelayConnection(opts.relayUrl, (raw) => this.hear(raw), opts.onStatus);
    setInterval(() => this.controller.tick(performance.now()), 50);
    // Works without a click when the browser allows autoplay (e.g. Chromium kiosk with
    // --autoplay-policy=no-user-gesture-required); otherwise call unlock() from a click.
    void this.unlock();
  }

  /** A protocol v1 message (JSON text or object) from anywhere; ignored if it has no sound. */
  hear(message: unknown): void {
    const cmd = parseVoiceCommand(message);
    if (cmd) this.controller.handle(cmd, performance.now());
  }

  get unlocked(): boolean {
    return this.synth.unlocked;
  }

  unlock(): Promise<void> {
    return this.synth.unlock().catch(() => {});
  }

  setMuted(muted: boolean): void {
    this.userMuted = muted;
    this.updateMute();
  }

  private updateMute(): void {
    this.controller.muted = this.userMuted || !this.synth.unlocked;
  }
}
