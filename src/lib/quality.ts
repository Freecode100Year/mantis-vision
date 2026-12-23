// Adaptive render resolution.
// The renderer draws at `scale` x the (pixel-capped) screen size. The controller
// watches real frame times and steps through fixed levels: down when the device
// cannot keep up with the camera, up again only after a sustained margin. Fixed
// levels and slow steps avoid reallocating the canvas over and over (jitter).
//
// Frames are drawn only when the camera delivers a new one, so the ceiling is the
// camera's frame rate; "keeping up" means getting close to it.

export const LEVELS = [1, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35] as const;

/** Most pixels the preview may have (device pixels), before the adaptive scale. */
export const PIXEL_CAP = 2_100_000;
export const PIXEL_CAP_LOW = 1_000_000;

/** Factor that brings a w x h device-pixel area under `cap` pixels (1 if already under). */
export function capFactor(w: number, h: number, cap: number): number {
  const px = w * h;
  return px > cap && px > 0 ? Math.sqrt(cap / px) : 1;
}

export class QualityController {
  private level: number;
  private ema = 0; // smoothed frame interval, ms
  private lastCheck = 0;
  private lastFrame = 0;
  private slow = 0; // consecutive checks below target
  private fast = 0; // consecutive checks at target
  private cameraFps = 30;

  constructor(
    private lowPower = false,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.level = this.topLevel;
  }

  get scale(): number { return LEVELS[this.level]; }
  get maxScale(): number { return LEVELS[this.topLevel]; }
  get minScale(): number { return LEVELS[LEVELS.length - 1]; }
  get targetFps(): number { return Math.min(this.cameraFps, this.lowPower ? 24 : 50); }
  get fps(): number { return this.ema > 0 ? 1000 / this.ema : 0; }
  private get topLevel(): number { return this.lowPower ? 3 : 0; }

  /** The rate the camera actually delivers (frames are only drawn when it does). */
  setCameraFps(fps: number): void {
    if (fps > 0 && Number.isFinite(fps)) this.cameraFps = Math.min(120, fps);
  }

  setLowPower(on: boolean): void {
    if (on === this.lowPower) return;
    this.lowPower = on;
    this.level = Math.max(this.level, this.topLevel);
    if (!on) this.level = this.topLevel;
    this.ema = 0;
    this.slow = this.fast = 0;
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
    if (this.ema > 0 && t - this.lastCheck > 2000) {
      this.lastCheck = t;
      const ratio = this.fps / this.targetFps;
      if (ratio < 0.8) { this.slow++; this.fast = 0; }
      else if (ratio > 0.95) { this.fast++; this.slow = 0; }
      else { this.slow = 0; this.fast = 0; }
      if (this.slow >= 2 && this.level < LEVELS.length - 1) { this.level++; this.slow = 0; }
      else if (this.fast >= 4 && this.level > this.topLevel) { this.level--; this.fast = 0; }
    }
    return this.scale;
  }
}
