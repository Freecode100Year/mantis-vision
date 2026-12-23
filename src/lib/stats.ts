// Scene statistics from the GPU's low-resolution analysis buffer
// (R = luminance, G = change since last frame, B = edge magnitude).
// Runs in a Web Worker; pure so it can be unit-tested.

export interface SceneStats {
  histogram: number[]; // 32 bins of luminance, normalized so the max bin is 1
  meanLuma: number; // 0..1
  contrast: number; // standard deviation of luminance, 0..0.5
  dynamicRangeEv: number; // log2 of (98th / 2nd percentile)
  clippedHighlights: number; // fraction at or near white
  motion: number; // fraction of the frame that changed
  edgeDensity: number; // fraction of edge pixels
  dominant: "暗部" | "中间调" | "高光";
}

export const BINS = 32;

export function computeStats(px: Uint8Array): SceneStats {
  const n = Math.floor(px.length / 4);
  const hist = new Array<number>(BINS).fill(0);
  const counts = new Array<number>(256).fill(0);
  let sum = 0, sum2 = 0, moving = 0, edges = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const l = px[i * 4];
    const v = l / 255;
    sum += v;
    sum2 += v * v;
    counts[l]++;
    hist[Math.min(BINS - 1, (l * BINS) >> 8)]++;
    if (px[i * 4 + 1] > 40) moving++;
    if (px[i * 4 + 2] > 64) edges++;
    if (l >= 250) clipped++;
  }
  const mean = n ? sum / n : 0;
  const variance = n ? Math.max(0, sum2 / n - mean * mean) : 0;
  const pct = (p: number) => {
    const target = p * n;
    let acc = 0;
    for (let i = 0; i < 256; i++) { acc += counts[i]; if (acc >= target) return i; }
    return 255;
  };
  const lo = Math.max(1, pct(0.02));
  const hi = Math.max(lo, pct(0.98));
  const max = Math.max(1, ...hist);
  const third = (a: number, b: number) => hist.slice(a, b).reduce((x, y) => x + y, 0);
  const tones = [third(0, 11), third(11, 22), third(22, 32)];
  const dominant = (["暗部", "中间调", "高光"] as const)[tones.indexOf(Math.max(...tones))];
  return {
    histogram: hist.map((h) => h / max),
    meanLuma: mean,
    contrast: Math.sqrt(variance),
    dynamicRangeEv: Math.log2(hi / lo),
    clippedHighlights: n ? clipped / n : 0,
    motion: n ? moving / n : 0,
    edgeDensity: n ? edges / n : 0,
    dominant,
  };
}
