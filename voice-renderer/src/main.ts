import './style.css';
import { SOUNDS } from './audio/sounds.ts';
import { defaultRelayUrl } from './net/connection.ts';
import { loadSettings, Panel } from './ui/panel.ts';
import { Scope } from './ui/scope.ts';
import { Voice } from './voice/voice.ts';

/**
 * The voice's own page (the "sound lab"): the voice plus a test panel.
 *   relay (brain, face_send.py, ...) -> Voice (parse -> VoiceController -> Synth) -> speakers
 *   test buttons ----------------------------------^
 */
const settings = loadSettings();
const url = defaultRelayUrl();

const panel = new Panel(document.querySelector('#app')!, settings, {
  unlock: () => void voice.unlock(),
  say: (id) => {
    void voice.unlock();
    voice.controller.say(id, performance.now());
  },
  settings: (s) => {
    voice.synth.setVolume(s.volume);
    voice.synth.pitch = s.pitch;
    voice.setMuted(s.muted);
  },
});

const voice = new Voice({
  relayUrl: url,
  volume: settings.volume,
  pitch: settings.pitch,
  onEvent: (e) => {
    if (e.kind === 'play') {
      panel.showSaying(e.id, 600);
      panel.log(`♪ ${SOUNDS[e.id].label}  (${e.cause})`);
    } else {
      panel.log(`· skipped ${SOUNDS[e.id].label}: ${e.reason}`);
    }
  },
  onStatus: (status) => panel.setStatus(status, url),
});
voice.setMuted(settings.muted);

voice.synth.ctx.addEventListener('statechange', () => panel.setUnlocked(voice.unlocked));
panel.setUnlocked(voice.unlocked);
new Scope(panel.scopeCanvas, voice.synth.analyser);
