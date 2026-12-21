import { EXPRESSIONS, GESTURES, type Command, type ExpressionName } from '../protocol.ts';
import type { ConnectionStatus } from '../net/connection.ts';

/**
 * Test tools for working without the brain: an overlay panel, keyboard
 * shortcuts and "follow the mouse". Everything here produces the same
 * Command objects the WebSocket delivers, so testing here tests the real path.
 */
export class TestPanel {
  private root: HTMLDivElement;
  private statusEl!: HTMLSpanElement;
  private logEl!: HTMLDivElement;
  private intensity = 1;
  private followMouse = false;
  private followEl!: HTMLInputElement;

  constructor(private dispatch: (cmd: Command, source: string) => void, visible: boolean) {
    this.root = document.createElement('div');
    this.root.className = 'panel';
    this.root.hidden = !visible;
    this.build();
    document.body.appendChild(this.root);
    this.bindKeys();
    this.bindMouse();
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
  }

  setStatus(s: ConnectionStatus, url: string): void {
    this.statusEl.textContent = s === 'open' ? `connected: ${url}` : `${s}... (${url})`;
    this.statusEl.dataset.state = s;
  }

  log(line: string): void {
    const row = document.createElement('div');
    row.textContent = line;
    this.logEl.prepend(row);
    while (this.logEl.childElementCount > 8) this.logEl.lastElementChild?.remove();
  }

  private send(cmd: Command): void {
    this.dispatch(cmd, 'panel');
  }

  private build(): void {
    const keyOf = (i: number) => `${i + 1}`;
    this.root.innerHTML = `
      <h2>Face test panel <small>(H to hide)</small></h2>
      <div class="status">relay: <span></span></div>
      <h3>Expression</h3>
      <div class="row expr"></div>
      <label class="slider">intensity <input type="range" min="0" max="1" step="0.05" value="1"></label>
      <h3>Gestures</h3>
      <div class="row gest"></div>
      <h3>Gaze <small>(drag in the pad)</small></h3>
      <div class="gaze-pad"><div class="dot"></div></div>
      <label><input type="checkbox" class="follow"> follow mouse (M)</label>
      <label><input type="checkbox" class="idle" checked> idle life (I)</label>
      <h3>Last commands</h3>
      <div class="log"></div>`;

    this.statusEl = this.root.querySelector('.status span')!;
    this.logEl = this.root.querySelector('.log')!;

    const exprRow = this.root.querySelector('.expr')!;
    EXPRESSIONS.forEach((name, i) => {
      const b = document.createElement('button');
      b.textContent = `${keyOf(i)} ${name}`;
      b.onclick = () => this.expression(name);
      exprRow.appendChild(b);
    });

    const gestRow = this.root.querySelector('.gest')!;
    const blink = document.createElement('button');
    blink.textContent = 'B blink';
    blink.onclick = () => this.send({ type: 'blink' });
    gestRow.appendChild(blink);
    for (const name of GESTURES) {
      const b = document.createElement('button');
      b.textContent = `${GESTURE_KEYS[name].toUpperCase()} ${name}`;
      b.onclick = () => this.send({ type: 'gesture', name });
      gestRow.appendChild(b);
    }

    const slider = this.root.querySelector<HTMLInputElement>('.slider input')!;
    slider.oninput = () => (this.intensity = Number(slider.value));

    this.followEl = this.root.querySelector<HTMLInputElement>('.follow')!;
    this.followEl.onchange = () => this.setFollow(this.followEl.checked);
    const idle = this.root.querySelector<HTMLInputElement>('.idle')!;
    idle.onchange = () => this.send({ type: 'idle', enabled: idle.checked });

    // Gaze pad: drag to look; releasing hands gaze back to idle after a moment.
    const pad = this.root.querySelector<HTMLDivElement>('.gaze-pad')!;
    const dot = pad.querySelector<HTMLDivElement>('.dot')!;
    const onPad = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = ((e.clientY - r.top) / r.height) * 2 - 1;
      dot.style.left = `${((x + 1) / 2) * 100}%`;
      dot.style.top = `${((y + 1) / 2) * 100}%`;
      this.send({ type: 'gaze', x: clampUnit(x), y: clampUnit(y), holdMs: 2000 });
    };
    pad.onpointerdown = (e) => {
      pad.setPointerCapture(e.pointerId);
      onPad(e);
      pad.onpointermove = onPad;
    };
    pad.onpointerup = () => (pad.onpointermove = null);
  }

  private expression(name: ExpressionName): void {
    this.send({ type: 'expression', name, intensity: this.intensity });
  }

  private setFollow(on: boolean): void {
    this.followMouse = on;
    this.followEl.checked = on;
    if (!on) this.send({ type: 'gaze_release' });
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
      const k = e.key.toLowerCase();
      const n = Number(k);
      if (n >= 1 && n <= EXPRESSIONS.length) return this.expression(EXPRESSIONS[n - 1]);
      if (k === 'b') return this.send({ type: 'blink' });
      const gesture = GESTURES.find((g) => GESTURE_KEYS[g] === k);
      if (gesture) return this.send({ type: 'gesture', name: gesture });
      if (k === 'h' || k === '`') return this.toggle();
      if (k === 'm') return this.setFollow(!this.followMouse);
      if (k === 'i') {
        const idle = this.root.querySelector<HTMLInputElement>('.idle')!;
        idle.checked = !idle.checked;
        return this.send({ type: 'idle', enabled: idle.checked });
      }
      if (k === 'f') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
      }
      if (k === 'r') return this.send({ type: 'reset' });
    });
  }

  private bindMouse(): void {
    window.addEventListener('mousemove', (e) => {
      if (!this.followMouse) return;
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = (e.clientY / window.innerHeight) * 2 - 1;
      // Not logged: it would flood the log.
      this.dispatch({ type: 'gaze', x: clampUnit(x * 1.3), y: clampUnit(y * 1.3), holdMs: 1500 }, 'mouse');
    });
  }
}

const GESTURE_KEYS: Record<(typeof GESTURES)[number], string> = {
  nod: 'n',
  shake: 's',
  tilt: 't',
  bounce: 'j',
  wink: 'w',
  look_around: 'l',
};

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));
