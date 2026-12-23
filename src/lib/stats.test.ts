import { describe, expect, it } from "vitest";
import { BINS, computeStats } from "./stats";

function buffer(pixels: [number, number, number][]): Uint8Array {
  const b = new Uint8Array(pixels.length * 4);
  pixels.forEach(([l, m, e], i) => b.set([l, m, e, 255], i * 4));
  return b;
}

describe("computeStats", () => {
  it("measures a flat mid-grey frame", () => {
    const s = computeStats(buffer(Array.from({ length: 100 }, () => [128, 0, 0])));
    expect(s.histogram).toHaveLength(BINS);
    expect(s.meanLuma).toBeCloseTo(128 / 255, 3);
    expect(s.contrast).toBeCloseTo(0, 5);
    expect(s.dynamicRangeEv).toBe(0);
    expect(s.motion).toBe(0);
    expect(s.dominant).toBe("中间调");
  });
  it("sees contrast, dynamic range, clipping, motion and edges", () => {
    const px: [number, number, number][] = [];
    for (let i = 0; i < 50; i++) px.push([8, 0, 0]);
    for (let i = 0; i < 50; i++) px.push([255, 200, 255]);
    const s = computeStats(buffer(px));
    expect(s.contrast).toBeGreaterThan(0.45);
    expect(s.dynamicRangeEv).toBeCloseTo(Math.log2(255 / 8), 1);
    expect(s.clippedHighlights).toBeCloseTo(0.5);
    expect(s.motion).toBeCloseTo(0.5);
    expect(s.edgeDensity).toBeCloseTo(0.5);
    expect(Math.max(...s.histogram)).toBe(1);
  });
  it("handles an empty buffer", () => {
    expect(computeStats(new Uint8Array(0)).meanLuma).toBe(0);
  });
});
