import { describe, expect, it } from "vitest";
import { capFactor, LEVELS, PIXEL_CAP, QualityController } from "./quality";

function run(q: QualityController, fps: number, seconds: number, start = 0): number {
  let t = start;
  for (let i = 0; i < fps * seconds; i++) { t += 1000 / fps; q.frame(t); }
  return t;
}

describe("QualityController", () => {
  it("steps down on a slow device, never below the lowest level", () => {
    const q = new QualityController(false, () => 0);
    run(q, 12, 120);
    expect(q.scale).toBe(q.minScale);
  });
  it("keeping up with a 30 fps camera is not 'slow' (frames are drawn per camera frame)", () => {
    const q = new QualityController(false, () => 0);
    q.setCameraFps(30);
    run(q, 30, 60);
    expect(q.scale).toBe(1);
  });
  it("steps back up only after a sustained margin", () => {
    const q = new QualityController(false, () => 0);
    q.setCameraFps(30);
    let t = run(q, 15, 20);
    const low = q.scale;
    expect(low).toBeLessThan(1);
    t = run(q, 30, 5, t);
    expect(q.scale).toBeLessThanOrEqual(low); // not raised yet: needs several good checks in a row
    run(q, 30, 60, t);
    expect(q.scale).toBe(1);
  });
  it("only uses fixed levels", () => {
    const q = new QualityController(false, () => 0);
    run(q, 10, 30);
    expect(LEVELS).toContain(q.scale);
  });
  it("low-power mode starts lower and skips frames above 30 fps", () => {
    const q = new QualityController(true, () => 0);
    expect(q.scale).toBeLessThanOrEqual(0.6);
    q.frame(1000);
    expect(q.shouldRender(1010)).toBe(false);
    expect(q.shouldRender(1040)).toBe(true);
    q.setLowPower(false);
    expect(q.shouldRender(1001)).toBe(true);
    expect(q.scale).toBe(1);
  });
});

describe("capFactor", () => {
  it("caps a large phone screen at the pixel budget", () => {
    const k = capFactor(1290, 2796, PIXEL_CAP); // 3.6 MP
    expect(1290 * k * 2796 * k).toBeCloseTo(PIXEL_CAP, -3);
    expect(capFactor(800, 600, PIXEL_CAP)).toBe(1);
  });
});
