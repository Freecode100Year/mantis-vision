import { describe, expect, it } from "vitest";
import { describeCapture, extensionFor, fileName, pickVideoMime, timestamp } from "./media";
import { DEFAULTS, MODE_INFO } from "./settings";

describe("media", () => {
  it("prefers MP4 (iOS Safari) and falls back to WebM", () => {
    expect(pickVideoMime((t) => t === "video/mp4")).toBe("video/mp4");
    expect(pickVideoMime((t) => t.startsWith("video/webm"))).toBe("video/webm;codecs=vp9");
    expect(pickVideoMime(() => false)).toBeNull();
    expect(pickVideoMime(() => { throw new Error("x"); })).toBeNull();
  });
  it("names files by mode, kind and time", () => {
    const d = new Date(2026, 11, 23, 9, 5, 7);
    expect(timestamp(d)).toBe("20261223-090507");
    expect(fileName("effect", "hyper", extensionFor("image/png"), d)).toBe("mantis-hyper-effect-20261223-090507.png");
    expect(extensionFor("video/mp4;codecs=avc1")).toBe("mp4");
    expect(extensionFor("video/webm")).toBe("webm");
    expect(extensionFor("image/jpeg")).toBe("jpg");
  });
  it("capture parameters always state that the effect is a simulation", () => {
    for (const mode of ["multispectral", "polarization", "compound", "hyper"] as const) {
      const info = describeCapture({ ...DEFAULTS, mode }, { facing: "environment", width: 1920, height: 1080 });
      expect(info.lines[0]).toContain(MODE_INFO[mode].zh);
      expect(info.lines.at(-1)).toBe(MODE_INFO[mode].note);
      expect(info.resolution).toBe("1920×1080");
    }
    expect(MODE_INFO.multispectral.note).toMatch(/模拟/);
    expect(MODE_INFO.polarization.note).toMatch(/模拟/);
  });
});
