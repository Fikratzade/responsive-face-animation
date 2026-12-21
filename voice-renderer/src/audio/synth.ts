import { recipeDuration, type SoundRecipe, type Tone } from './recipe.ts';

export interface PlayOptions {
  /** 0..1, scales the volume (0.5..1 of full), so a slight smile is a softer chirp. */
  intensity?: number;
  /** Random variation 0..1. 0 = identical every time. Default 1. */
  variation?: number;
}

/**
 * Plays SoundRecipes with the Web Audio API.
 *
 *   tone: Oscillator ─(FM + vibrato on frequency)─▶ [LowPass] ─▶ Gain (envelope) ─┐
 *   tone: ...                                                                     ├▶ master Gain ─▶ Compressor ─▶ speakers
 *                                                                                 │                     └▶ Analyser (for the scope)
 *
 * Every node is created per tone and stopped right after it, so nothing keeps running between sounds.
 * Browsers start an AudioContext "suspended" until the page gets a click; call `unlock()` from one.
 */
export class Synth {
  readonly ctx: AudioContext;
  readonly analyser: AnalyserNode;
  /** Base pitch of the whole voice. 1 = as written in sounds.ts. */
  pitch = 1;
  private master: GainNode;

  constructor(volume = 0.85) {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = volume;
    const comp = this.ctx.createDynamicsCompressor(); // keeps overlapping tones from clipping
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    comp.connect(this.analyser);
  }

  get unlocked(): boolean {
    return this.ctx.state === 'running';
  }

  /** Must be called from a user gesture (click / key) the first time. */
  async unlock(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  setVolume(v: number): void {
    this.master.gain.setTargetAtTime(Math.min(1, Math.max(0, v)), this.ctx.currentTime, 0.02);
  }

  /** Schedules the sound now and returns its length in seconds. */
  play(recipe: SoundRecipe, opts: PlayOptions = {}): number {
    const variation = opts.variation ?? 1;
    const intensity = opts.intensity ?? 1;
    // Each time a little different: up to ±5% pitch and ±8% tempo.
    const pitch = this.pitch * (1 + (Math.random() * 2 - 1) * 0.05 * variation);
    const tempo = 1 + (Math.random() * 2 - 1) * 0.08 * variation;
    const volume = 0.5 + 0.5 * intensity;
    const t0 = this.ctx.currentTime + 0.01;
    for (const tone of recipe.tones) this.playTone(tone, t0, pitch, tempo, volume);
    return recipeDuration(recipe) * tempo;
  }

  private playTone(tone: Tone, t0: number, pitch: number, tempo: number, volume: number): void {
    const { ctx } = this;
    const start = t0 + tone.at * tempo;
    const dur = tone.dur * tempo;
    const end = start + dur;

    const osc = ctx.createOscillator();
    osc.type = tone.wave;
    const path = tone.freq.map((f) => f * pitch);
    osc.frequency.setValueAtTime(path[0], start);
    for (let i = 1; i < path.length; i++) {
      osc.frequency.exponentialRampToValueAtTime(path[i], start + (dur * i) / (path.length - 1));
    }

    const stopAt: AudioScheduledSourceNode[] = [osc];
    if (tone.fm) {
      // Modulator follows the carrier's pitch path, so the timbre stays the same while gliding.
      const mod = ctx.createOscillator();
      mod.frequency.setValueAtTime(path[0] * tone.fm.ratio, start);
      for (let i = 1; i < path.length; i++) {
        mod.frequency.exponentialRampToValueAtTime(path[i] * tone.fm.ratio, start + (dur * i) / (path.length - 1));
      }
      const amount = ctx.createGain();
      amount.gain.value = path[0] * tone.fm.index;
      mod.connect(amount).connect(osc.frequency);
      mod.start(start);
      stopAt.push(mod);
    }
    if (tone.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.type = tone.vibrato.shape ?? 'sine';
      lfo.frequency.value = tone.vibrato.rate;
      const depth = ctx.createGain();
      // cents -> Hz around the starting pitch (close enough for small depths)
      depth.gain.value = path[0] * (2 ** (tone.vibrato.depth / 1200) - 1);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      stopAt.push(lfo);
    }

    const env = ctx.createGain();
    const peak = (tone.gain ?? 0.5) * volume;
    const attack = Math.min(tone.attack ?? 0.008, dur * 0.5);
    // Fade in, hold (slightly softening), then a short exponential release: full-bodied, no clicks.
    const release = Math.min(tone.release ?? 0.06, dur * 0.5);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.linearRampToValueAtTime(peak * 0.8, Math.max(start + attack, end - release));
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    let node: AudioNode = osc;
    if (tone.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = tone.lowpass;
      lp.Q.value = 0.7;
      node = node.connect(lp);
    }
    node.connect(env).connect(this.master);

    osc.start(start);
    for (const s of stopAt) s.stop(end + 0.02);
    osc.onended = () => env.disconnect();
  }
}
