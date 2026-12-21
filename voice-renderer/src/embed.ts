/**
 * Runs the voice inside ANOTHER page, e.g. the face, so you only open one URL.
 * Served as /embed.js (dev and preview). The host page only needs:
 *
 *   import('http://<host>:5174/embed.js')
 *
 * It brings no UI except a small "click for sound" hint until the browser allows
 * sound. The first click or key press anywhere on the page turns the sound on.
 * The relay is the host page's own /ws (where the face serves it), or ?ws=... from the page URL.
 * The host page can also pass commands that never go through the relay (its own buttons,
 * keyboard) as window events: dispatchEvent(new CustomEvent('face-command', { detail: cmd })).
 */
import { SOUNDS } from './audio/sounds.ts';
import { Voice } from './voice/voice.ts';

declare global {
  interface Window {
    robotVoice?: Voice;
  }
}

function relayUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('ws');
  if (fromQuery) return fromQuery;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

function start(): Voice {
  const voice = new Voice({ relayUrl: relayUrl() });

  const hint = document.createElement('div');
  hint.textContent = '🔇 click for sound';
  let wasUnlocked = false;
  Object.assign(hint.style, {
    position: 'fixed', left: '12px', bottom: '12px', padding: '4px 10px', borderRadius: '99px',
    background: 'rgba(14, 22, 44, 0.75)', color: '#8fb3e0', font: '12px system-ui, sans-serif',
    pointerEvents: 'none', zIndex: '1000',
  });
  const update = () => {
    if (voice.unlocked && !wasUnlocked) {
      // Say hello the moment sound comes on, so you know it works before the brain says anything.
      voice.synth.play(SOUNDS.happy);
      hint.textContent = '🔊 sound on';
      setTimeout(() => (hint.hidden = true), 1500);
    } else if (voice.unlocked) {
      hint.hidden = true;
    } else {
      hint.textContent = '🔇 click for sound';
      hint.hidden = false;
    }
    wasUnlocked = voice.unlocked;
  };
  document.body.append(hint);
  voice.synth.ctx.addEventListener('statechange', update);
  update();

  // Any click or key on the page is the user gesture browsers need before playing sound.
  const unlock = () => void voice.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  window.addEventListener('face-command', (e) => voice.hear((e as CustomEvent).detail));
  return voice;
}

// Load once, even if the host page imports this twice.
window.robotVoice ??= start();
