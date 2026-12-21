import './style.css';
import { SOUNDS } from './audio/sounds.ts';
import { Synth } from './audio/synth.ts';
import { defaultRelayUrl, RelayConnection } from './net/connection.ts';
import { parseVoiceCommand } from './protocol.ts';
import { loadSettings, Panel, type PanelSettings } from './ui/panel.ts';
import { Scope } from './ui/scope.ts';
import { VoiceController } from './voice/controller.ts';

/**
 * Wiring only. Data flows one way:
 *   relay (brain, face_send.py, ...) -> parseVoiceCommand -> VoiceController -> Synth -> speakers
 *   test buttons ---------------------------------------------^
 */
const settings = loadSettings();
const synth = new Synth(settings.volume);
synth.pitch = settings.pitch;

const panel = new Panel(document.querySelector('#app')!, settings, {
  unlock: () => void synth.unlock(),
  say: (id) => {
    void synth.unlock();
    controller.say(id, performance.now());
  },
  settings: applySettings,
});

const controller = new VoiceController(
  { play: (id, intensity) => synth.play(SOUNDS[id], { intensity }) * 1000 },
  undefined,
  (e) => {
    if (e.kind === 'play') {
      panel.showSaying(e.id, 600);
      panel.log(`♪ ${SOUNDS[e.id].label}  (${e.cause})`);
    } else {
      panel.log(`· skipped ${SOUNDS[e.id].label}: ${e.reason}`);
    }
  },
);

function applySettings(s: PanelSettings): void {
  synth.setVolume(s.volume);
  synth.pitch = s.pitch;
  // Locked audio can't play: treat it as muted so nothing piles up for later.
  controller.muted = s.muted || !synth.unlocked;
}

synth.ctx.addEventListener('statechange', () => {
  panel.setUnlocked(synth.unlocked);
  applySettings(settings);
});
// Works without a click when the browser allows autoplay (e.g. Chromium kiosk with
// --autoplay-policy=no-user-gesture-required); otherwise the overlay asks for one.
void synth.unlock().catch(() => {});
panel.setUnlocked(synth.unlocked);
applySettings(settings);

const url = defaultRelayUrl();
new RelayConnection(
  url,
  (raw) => {
    const cmd = parseVoiceCommand(raw);
    if (cmd) controller.handle(cmd, performance.now());
  },
  (status) => panel.setStatus(status, url),
);

setInterval(() => controller.tick(performance.now()), 50);
new Scope(panel.scopeCanvas, synth.analyser);
