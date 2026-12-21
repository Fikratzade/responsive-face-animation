import { describe, expect, it } from 'vitest';
import type { SoundId } from '../src/audio/sounds.ts';
import { parseVoiceCommand } from '../src/protocol.ts';
import { DEFAULT_VOICE_CONFIG, VoiceController, type VoiceEvent } from '../src/voice/controller.ts';

/** A voice whose every sound lasts 300 ms, recording what it plays. */
function setup() {
  const played: SoundId[] = [];
  const events: VoiceEvent[] = [];
  const voice = new VoiceController(
    { play: (id) => (played.push(id), 300) },
    DEFAULT_VOICE_CONFIG,
    (e) => events.push(e),
  );
  const send = (json: object, t: number) => voice.handle(parseVoiceCommand(json)!, t);
  return { voice, played, events, send };
}

describe('parseVoiceCommand', () => {
  it('ignores what the voice has no sound for', () => {
    expect(parseVoiceCommand({ type: 'gaze', x: 0, y: 0 })).toBeNull();
    expect(parseVoiceCommand({ type: 'expression', name: 'dancing' })).toBeNull();
    expect(parseVoiceCommand('not json')).toBeNull();
  });
  it('defaults and clamps intensity', () => {
    expect(parseVoiceCommand('{"type":"expression","name":"happy"}')).toEqual({
      type: 'expression', name: 'happy', intensity: 1 });
    expect(parseVoiceCommand({ type: 'expression', name: 'sad', intensity: 3 })).toMatchObject({ intensity: 1 });
  });
});

describe('VoiceController', () => {
  it('plays on an expression change, not on intensity updates', () => {
    const { played, send } = setup();
    send({ type: 'expression', name: 'happy', intensity: 0.6 }, 0);
    send({ type: 'expression', name: 'happy', intensity: 0.9 }, 500);
    expect(played).toEqual(['happy']);
  });

  it('stays quiet for neutral, gaze and blink', () => {
    const { played, send } = setup();
    send({ type: 'expression', name: 'neutral' }, 0);
    send({ type: 'blink' }, 10);
    expect(parseVoiceCommand({ type: 'gaze', x: 1, y: 0 })).toBeNull();
    expect(played).toEqual([]);
  });

  it('plays expression then gesture one after the other', () => {
    const { voice, played, send } = setup();
    send({ type: 'expression', name: 'happy' }, 0);
    send({ type: 'gesture', name: 'bounce' }, 0);
    expect(played).toEqual(['happy']);
    voice.tick(200);
    expect(played).toEqual(['happy']); // still saying "happy"
    voice.tick(300 + DEFAULT_VOICE_CONFIG.gapMs);
    expect(played).toEqual(['happy', 'bounce']);
  });

  it('does not repeat the same sound right away', () => {
    const { played, send } = setup();
    send({ type: 'gesture', name: 'nod' }, 0);
    send({ type: 'gesture', name: 'nod' }, 1000);
    send({ type: 'gesture', name: 'nod' }, 1000 + DEFAULT_VOICE_CONFIG.repeatCooldownMs);
    expect(played).toEqual(['nod', 'nod']);
  });

  it('drops sounds beyond the queue and stale ones', () => {
    const { voice, played, events, send } = setup();
    send({ type: 'expression', name: 'happy' }, 0); // playing until 300
    send({ type: 'gesture', name: 'wink' }, 0); // queued
    send({ type: 'gesture', name: 'nod' }, 0); // queued
    send({ type: 'gesture', name: 'shake' }, 0); // queue full
    expect(events).toContainEqual({ kind: 'skip', id: 'shake', reason: 'too much at once' });
    voice.tick(5000); // everything waiting is stale by now
    expect(played).toEqual(['happy']);
  });

  it('reset forgets the expression and the queue', () => {
    const { voice, played, send } = setup();
    send({ type: 'expression', name: 'sad' }, 0);
    send({ type: 'gesture', name: 'tilt' }, 0);
    send({ type: 'reset' }, 10);
    voice.tick(1000);
    expect(played).toEqual(['sad']);
    send({ type: 'expression', name: 'sad' }, 3000); // sad again after a reset: say it
    expect(played).toEqual(['sad', 'sad']);
  });

  it('skips everything while muted', () => {
    const { voice, played, send } = setup();
    voice.muted = true;
    send({ type: 'expression', name: 'angry' }, 0);
    expect(played).toEqual([]);
  });
});
