import type { FaceFrame } from './controller.ts';
import { clamp, lerp, smoothstep } from './spring.ts';

/** Colours in one place so the look is easy to restyle. */
export const THEME = {
  bgInner: '#16213f',
  bgOuter: '#070b18',
  eye: '#eef6ff',
  eyeGlow: 'rgba(140, 220, 255, 0.55)',
  iris: '#1a2550',
  irisRing: '#5fd4ff',
  pupil: '#070b18',
  brow: 'rgba(200, 235, 255, 0.85)',
  mouth: '#eef6ff',
  mouthInside: '#2a1530',
  tongue: '#ff7a9c',
  blush: '255, 120, 160',
};

/**
 * Draws one FaceFrame onto a canvas. Stateless: given the same frame it
 * always draws the same picture, so all motion lives in the controller.
 *
 * Coordinates: everything is measured in "face units" (u) = a fraction of the
 * face size, so the face scales to any screen.
 */
export class FaceRenderer {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not supported');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(f: FaceFrame): void {
    const { ctx, w, h } = this;
    const u = Math.min(w * 0.85, h * 1.15); // face size in pixels

    // Background: a soft vignette, like a glowing screen.
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    bg.addColorStop(0, THEME.bgInner);
    bg.addColorStop(1, THEME.bgOuter);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    // Whole-face transform: head position, roll and a little squash & stretch.
    ctx.translate(w / 2 + f.headX * u, h / 2 + f.headY * u);
    ctx.rotate(f.headTilt);
    ctx.scale(1 - f.stretch * 0.5, 1 + f.stretch);

    this.drawBlush(f, u);
    this.drawEye(f, u, -1);
    this.drawEye(f, u, 1);
    this.drawMouth(f, u);
    ctx.restore();
  }

  /** side: -1 = left eye on screen, +1 = right eye. */
  private drawEye(f: FaceFrame, u: number, side: -1 | 1): void {
    const { ctx } = this;
    const cx = side * 0.21 * u;
    const cy = -0.06 * u;
    const ew = 0.17 * u * f.eyeScale;
    const eh = 0.21 * u * f.eyeScale;
    const left = cx - ew / 2;
    const top = cy - eh / 2;
    const blink = side < 0 ? f.blinkL : f.blinkR;
    const inner = -side; // direction pointing toward the nose

    // Lid edges as functions of x. Upper lid covers from the top, lower from below;
    // a blink pulls both toward a meeting line ~60% down the eye.
    const upperCover = lerp(clamp(f.upperLid, 0, 1), 0.6, blink);
    const lowerCover = lerp(clamp(f.lowerLid, 0, 1), 0.4, blink);
    const upperY = (x: number) => {
      const n = (x - cx) / (ew / 2); // -1..1 across the eye
      const tilt = -f.lidTilt * n * inner * eh * 0.22 * (1 - blink);
      const sag = (1 - n * n) * eh * 0.04 * upperCover; // lids curve slightly
      return top + eh * upperCover + tilt + sag;
    };
    const lowerY = (x: number) => {
      const n = (x - cx) / (ew / 2);
      const bulge = (1 - n * n) * eh * 0.3 * f.lowerLidCurve * clamp(f.lowerLid * 3, 0, 1);
      return top + eh * (1 - lowerCover) - bulge;
    };

    // How closed the eye looks overall, used to fade in the "closed eye" line.
    const openness = (lowerY(cx) - upperY(cx)) / eh;

    // 1) The eye shape (rounded rect), clipped to the space between the lids.
    ctx.save();
    roundRect(ctx, left, top, ew, eh, Math.min(ew, eh) * 0.48);
    ctx.clip();
    const N = 20;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const x = left + (ew * i) / N;
      ctx[i === 0 ? 'moveTo' : 'lineTo'](x, upperY(x));
    }
    for (let i = N; i >= 0; i--) {
      const x = left + (ew * i) / N;
      ctx.lineTo(x, Math.max(lowerY(x), upperY(x)));
    }
    ctx.closePath();
    ctx.clip();

    ctx.shadowColor = THEME.eyeGlow;
    ctx.shadowBlur = u * 0.04;
    ctx.fillStyle = THEME.eye;
    ctx.fillRect(left - 2, top - 2, ew + 4, eh + 4);
    ctx.shadowBlur = 0;

    // 2) The eyeball: iris + pupil + sparkles, moved by gaze.
    const r = ew * 0.3 * f.pupilSize;
    const px = cx + clamp(f.gazeX, -1.2, 1.2) * (ew / 2 - r * 0.85);
    const py = cy + clamp(f.gazeY, -1.2, 1.2) * (eh / 2 - r * 0.85);
    ctx.fillStyle = THEME.irisRing;
    circle(ctx, px, py, r);
    const irisGrad = ctx.createRadialGradient(px, py - r * 0.3, r * 0.1, px, py, r * 0.88);
    irisGrad.addColorStop(0, '#2d4a8a');
    irisGrad.addColorStop(1, THEME.iris);
    ctx.fillStyle = irisGrad;
    circle(ctx, px, py, r * 0.86);
    ctx.fillStyle = THEME.pupil;
    circle(ctx, px, py, r * 0.48);
    // Sparkles stay at a fixed "light" position on the iris: cute and lively.
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    circle(ctx, px - r * 0.32, py - r * 0.36, r * 0.24);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    circle(ctx, px + r * 0.3, py + r * 0.3, r * 0.1);
    ctx.restore();

    // 3) When nearly closed, draw a soft lid line so a blink reads as "closed", not "gone".
    const closedAlpha = 1 - smoothstep(openness / 0.18);
    if (closedAlpha > 0.01) {
      const yLine = upperY(cx);
      ctx.save();
      ctx.globalAlpha = closedAlpha;
      ctx.strokeStyle = THEME.eye;
      ctx.lineWidth = u * 0.016;
      ctx.lineCap = 'round';
      ctx.shadowColor = THEME.eyeGlow;
      ctx.shadowBlur = u * 0.02;
      ctx.beginPath();
      ctx.moveTo(left + ew * 0.08, yLine - eh * 0.02);
      ctx.quadraticCurveTo(cx, yLine + eh * 0.12, left + ew * 0.92, yLine - eh * 0.02);
      ctx.stroke();
      ctx.restore();
    }

    // 4) Eyebrow: a short rounded stroke above the eye.
    const browLift = f.browRaise + f.browAsym * side * 0.5;
    const by = top - u * 0.045 - browLift * u * 0.035 + upperCover * eh * 0.15;
    const tiltDy = f.browTilt * u * 0.03; // + raises the inner end (sad), - lowers it (angry)
    const bx0 = cx - ew * 0.4;
    const bx1 = cx + ew * 0.4;
    const yAt = (x: number) => by - tiltDy * ((x - cx) / (ew * 0.4)) * inner;
    ctx.save();
    ctx.strokeStyle = THEME.brow;
    ctx.lineWidth = u * 0.017;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx0, yAt(bx0));
    ctx.quadraticCurveTo(cx, by - u * 0.012, bx1, yAt(bx1));
    ctx.stroke();
    ctx.restore();
  }

  private drawMouth(f: FaceFrame, u: number): void {
    const { ctx } = this;
    const my = 0.19 * u;
    const half = 0.085 * u * f.mouthWidth;
    const curve = f.mouthCurve;
    const open = clamp(f.mouthOpen, 0, 1);

    // Upper lip curve: corners lift with a smile, the middle dips.
    const cornerY = my - curve * u * 0.035;
    const upperMidY = my + curve * u * 0.03;
    // Lower lip hangs below the upper one by the opening amount.
    const lowerMidY = upperMidY + open * u * 0.11 + Math.max(0, curve) * open * u * 0.03;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = THEME.mouth;
    ctx.lineWidth = u * 0.016;
    ctx.shadowColor = THEME.eyeGlow;
    ctx.shadowBlur = u * 0.02;

    // The lip outline: upper curve, and (when open) the lower curve back to the start.
    const lipPath = () => {
      ctx.beginPath();
      ctx.moveTo(-half, cornerY);
      // Cubic whose control height makes the curve pass exactly through upperMidY.
      // Controls slide toward the corners as the mouth opens, rounding it into an 'o'.
      const k = lerp(0.45, 0.95, smoothstep(open / 0.5));
      const cu = (8 * upperMidY - 2 * cornerY) / 6;
      ctx.bezierCurveTo(-half * k, cu, half * k, cu, half, cornerY);
      if (open > 0.01) {
        // Cubic with controls near the corners: a rounded 'U' (or 'o') instead of a 'V'.
        const c = (8 * lowerMidY - 2 * cornerY) / 6;
        ctx.bezierCurveTo(half * 0.95, c, -half * 0.95, c, -half, cornerY);
        ctx.closePath();
      }
    };

    if (open > 0.01) {
      lipPath();
      ctx.fillStyle = THEME.mouthInside;
      ctx.fill();
      // A little tongue peeking in when the mouth is open.
      ctx.save();
      ctx.clip();
      ctx.shadowBlur = 0;
      ctx.fillStyle = THEME.tongue;
      ctx.globalAlpha = smoothstep(open / 0.3) * 0.9;
      ctx.beginPath();
      ctx.ellipse(0, lowerMidY, half * 0.55, (lowerMidY - upperMidY) * 0.45 + 1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    lipPath();
    ctx.stroke();
    ctx.restore();
  }

  private drawBlush(f: FaceFrame, u: number): void {
    if (f.blush < 0.01) return;
    const { ctx } = this;
    for (const side of [-1, 1]) {
      const x = side * 0.3 * u;
      const y = 0.11 * u;
      const r = 0.065 * u;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${THEME.blush}, ${0.55 * f.blush})`);
      g.addColorStop(1, `rgba(${THEME.blush}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.3, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
