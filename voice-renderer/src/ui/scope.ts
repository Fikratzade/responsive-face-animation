/** A small live waveform of what the voice is playing, so you can see it work. */
export class Scope {
  private ctx: CanvasRenderingContext2D;
  private data: Uint8Array<ArrayBuffer>;

  constructor(
    private canvas: HTMLCanvasElement,
    private analyser: AnalyserNode,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.data = new Uint8Array(analyser.fftSize);
    requestAnimationFrame(this.draw);
  }

  private draw = (): void => {
    const { canvas, ctx, data } = this;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth * dpr;
    const h = canvas.clientHeight * dpr;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    this.analyser.getByteTimeDomainData(data);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 3 * dpr;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#7fe0ff';
    ctx.shadowColor = '#7fe0ff';
    ctx.shadowBlur = 12 * dpr;
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = (i / (data.length - 1)) * w;
      const y = h / 2 + ((data[i] - 128) / 128) * (h / 2) * 0.9;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    requestAnimationFrame(this.draw);
  };
}
