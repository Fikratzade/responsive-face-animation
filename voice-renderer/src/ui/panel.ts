import { EXPRESSION_SOUND, GESTURE_SOUND, SOUNDS, type SoundId } from '../audio/sounds.ts';
import type { ConnectionStatus } from '../net/connection.ts';

export interface PanelSettings {
  volume: number; // 0..1
  pitch: number; // 0.7..1.4
  muted: boolean;
}

export interface PanelHandlers {
  unlock: () => void;
  say: (id: SoundId) => void;
  settings: (s: PanelSettings) => void;
}

const STORAGE_KEY = 'robot-voice-settings';

export function loadSettings(): PanelSettings {
  const defaults: PanelSettings = { volume: 0.85, pitch: 1, muted: false };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') };
  } catch {
    return defaults;
  }
}

/** The test page: sound-on button, live scope, a button per sound, volume, pitch, mute, log. */
export class Panel {
  readonly scopeCanvas: HTMLCanvasElement;
  private statusEl: HTMLElement;
  private nowEl: HTMLElement;
  private logEl: HTMLElement;
  private overlay: HTMLElement;

  constructor(
    root: HTMLElement,
    private settings: PanelSettings,
    h: PanelHandlers,
  ) {
    const button = (id: SoundId, name: string) =>
      `<button data-say="${id}" title="${SOUNDS[id].label}">${name}</button>`;
    const emotions = Object.entries(EXPRESSION_SOUND)
      .filter(([, id]) => id)
      .map(([name, id]) => button(id!, name))
      .join('');
    const gestures = Object.entries(GESTURE_SOUND)
      .filter(([, id]) => id)
      .map(([name, id]) => button(id!, name.replace('_', ' ')))
      .join('');

    root.innerHTML = `
      <main class="card">
        <header>
          <h1>Robot Voice</h1>
          <span class="status" data-status="connecting">connecting…</span>
        </header>
        <canvas class="scope"></canvas>
        <p class="now">quiet</p>
        <h3>Emotions</h3><div class="row">${emotions}</div>
        <h3>Gestures</h3><div class="row">${gestures}</div>
        <div class="controls">
          <label>Volume <input type="range" name="volume" min="0" max="1" step="0.01" value="${settings.volume}"></label>
          <label>Voice pitch <input type="range" name="pitch" min="0.7" max="1.4" step="0.01" value="${settings.pitch}"></label>
          <label class="check"><input type="checkbox" name="muted" ${settings.muted ? 'checked' : ''}> Mute</label>
        </div>
        <h3>Heard</h3>
        <ol class="log"></ol>
      </main>
      <button class="overlay">🔊 Click to turn sound on<small>Browsers only play sound after a click</small></button>`;

    this.scopeCanvas = root.querySelector('.scope')!;
    this.statusEl = root.querySelector('.status')!;
    this.nowEl = root.querySelector('.now')!;
    this.logEl = root.querySelector('.log')!;
    this.overlay = root.querySelector('.overlay')!;

    this.overlay.addEventListener('click', () => h.unlock());
    root.querySelectorAll<HTMLButtonElement>('[data-say]').forEach((b) =>
      b.addEventListener('click', () => h.say(b.dataset.say as SoundId)),
    );
    root.querySelectorAll<HTMLInputElement>('.controls input').forEach((input) =>
      input.addEventListener('input', () => {
        const s = this.settings;
        if (input.name === 'muted') s.muted = input.checked;
        else s[input.name as 'volume' | 'pitch'] = Number(input.value);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
        h.settings(s);
      }),
    );
  }

  setUnlocked(unlocked: boolean): void {
    this.overlay.hidden = unlocked;
  }

  setStatus(s: ConnectionStatus, url: string): void {
    this.statusEl.dataset.status = s;
    this.statusEl.textContent = s === 'open' ? 'listening to the brain' : s;
    this.statusEl.title = url;
  }

  showSaying(id: SoundId, ms: number): void {
    this.nowEl.textContent = `♪ ${SOUNDS[id].label}`;
    this.nowEl.classList.add('on');
    window.setTimeout(() => {
      this.nowEl.classList.remove('on');
    }, ms);
  }

  log(text: string): void {
    const li = document.createElement('li');
    li.textContent = `${new Date().toLocaleTimeString()}  ${text}`;
    this.logEl.prepend(li);
    while (this.logEl.children.length > 14) this.logEl.lastElementChild!.remove();
  }
}
