import { describe, expect, it } from "vitest";
import { QualityController } from "./quality";

function run(q: QualityController, fps: number, seconds: number, start = 0): number {
  let t = start;
  for (let i = 0; i < fps * seconds; i++) { t += 1000 / fps; q.frame(t); }
  return t;
}

describe("QualityController", () => {
  it("lowers the resolution on a slow device and never below the minimum", () => {
    const q = new QualityController(false, () => 0);
    run(q, 15, 30);
    expect(q.scale).toBe(q.minScale);
  });
  it("raises it again when frames come fast", () => {
    const q = new QualityController(false, () => 0);
    const t = run(q, 15, 10);
    expect(q.scale).toBeLessThan(1);
    run(q, 60, 30, t);
    expect(q.scale).toBe(1);
  });
  it("low-power mode caps resolution and skips frames above 30 fps", () => {
    const q = new QualityController(true, () => 0);
    expect(q.scale).toBeLessThanOrEqual(0.55);
    q.frame(1000);
    expect(q.shouldRender(1010)).toBe(false);
    expect(q.shouldRender(1040)).toBe(true);
    q.setLowPower(false);
    expect(q.shouldRender(1001)).toBe(true);
  });
});
