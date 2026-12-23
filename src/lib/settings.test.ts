import { describe, expect, it } from "vitest";
import { DEFAULTS, loadSettings, resetSettings, sanitize, saveSettings } from "./settings";

describe("settings", () => {
  it("rejects unknown values and clamps ranges", () => {
    const s = sanitize({ mode: "xray", intensity: 9, hexDensity: 2, polarAngle: 30, spectral: "uv", midband: "yes", evil: 1 });
    expect(s.mode).toBe(DEFAULTS.mode);
    expect(s.intensity).toBe(1);
    expect(s.hexDensity).toBe(8);
    expect(s.polarAngle).toBe(DEFAULTS.polarAngle);
    expect(s.spectral).toBe("uv");
    expect(s.midband).toBe(DEFAULTS.midband);
    expect("evil" in s).toBe(false);
  });
  it("survives broken storage", () => {
    expect(loadSettings({ getItem: () => "{not json" })).toEqual(DEFAULTS);
    expect(loadSettings({ getItem: () => { throw new Error("denied"); } })).toEqual(DEFAULTS);
    expect(() => saveSettings(DEFAULTS, { setItem: () => { throw new Error("full"); } })).not.toThrow();
  });
  it("round-trips through storage", () => {
    let stored = "";
    saveSettings({ ...DEFAULTS, mode: "compound", hexDensity: 40 }, { setItem: (_k, v) => { stored = v; } });
    expect(loadSettings({ getItem: () => stored })).toMatchObject({ mode: "compound", hexDensity: 40 });
  });
  it("reset keeps the chosen mode and performance setting only", () => {
    const r = resetSettings({ ...DEFAULTS, mode: "hyper", lowPower: true, contrast: 1.8, edges: 0.1 });
    expect(r).toEqual({ ...DEFAULTS, mode: "hyper", lowPower: true });
  });
});
