// Adaptive render resolution and frame pacing.
// The renderer draws at `scale` x the screen's device pixels. The controller
// watches real frame times and lowers the scale when the device cannot keep up,
// raising it again when there is headroom. Low-power mode caps 30 fps and a
// smaller resolution.

export interface QualityState {
  scale: number;
  fps: number;
}

export class QualityController {
  scale: number;
  private ema = 0; // smoothed frame interval, ms
  private lastAdjust = 0;
  private lastFrame = 0;

  constructor(
    private lowPower = false,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.scale = this.maxScale;
  }

  get maxScale(): number { return this.lowPower ? 0.55 : 1; }
  get minScale(): number { return this.lowPower ? 0.3 : 0.4; }
  get targetFps(): number { return this.lowPower ? 30 : 50; }
  get fps(): number { return this.ema > 0 ? 1000 / this.ema : 0; }

  setLowPower(on: boolean): void {
    if (on === this.lowPower) return;
    this.lowPower = on;
    this.scale = Math.min(this.maxScale, Math.max(this.minScale, on ? this.maxScale : this.scale));
    this.ema = 0;
  }

  /** In low-power mode frames closer than the 30 fps budget are skipped. */
  shouldRender(t = this.now()): boolean {
    if (!this.lowPower) return true;
    return t - this.lastFrame >= 1000 / 30 - 2;
  }

  /** Call once per rendered frame. Returns the (possibly new) scale. */
  frame(t = this.now()): number {
    if (this.lastFrame > 0) {
      const dt = Math.min(250, t - this.lastFrame);
      this.ema = this.ema === 0 ? dt : this.ema * 0.9 + dt * 0.1;
    }
    this.lastFrame = t;
    if (this.ema > 0 && t - this.lastAdjust > 1500) {
      this.lastAdjust = t;
      const fps = this.fps;
      if (fps < this.targetFps * 0.8 && this.scale > this.minScale) {
        this.scale = Math.max(this.minScale, this.scale * 0.85);
      } else if (fps > this.targetFps * 1.1 && this.scale < this.maxScale) {
        this.scale = Math.min(this.maxScale, this.scale * 1.1);
      }
    }
    return this.scale;
  }
}
