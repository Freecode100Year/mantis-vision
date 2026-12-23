// Photo / video files: names, formats, metadata, saving.
import { MODE_INFO, SPECTRAL_INFO, type Settings } from "./settings";

export type PhotoFormat = "image/jpeg" | "image/png";

/** First container MediaRecorder supports, MP4 first (iOS Safari, newer Chrome). */
export function pickVideoMime(isSupported: (t: string) => boolean): string | null {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const t of candidates) {
    try { if (isSupported(t)) return t; } catch { /* keep looking */ }
  }
  return null;
}

export function extensionFor(mime: string): string {
  if (mime.startsWith("video/mp4")) return "mp4";
  if (mime.startsWith("video/webm")) return "webm";
  if (mime === "image/png") return "png";
  return "jpg";
}

export function timestamp(d = new Date()): string {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
}

export function fileName(kind: "effect" | "original" | "compare" | "video", mode: Settings["mode"], ext: string, d = new Date()): string {
  return `mantis-${mode}-${kind}-${timestamp(d)}.${ext}`;
}

export interface CaptureInfo {
  time: string;
  camera: string;
  resolution: string;
  lines: string[]; // human-readable parameter lines
}

/** The capture parameters, as printed under side-by-side images and shown in the review. */
export function describeCapture(s: Settings, opts: { facing: "user" | "environment"; width: number; height: number; date?: Date }): CaptureInfo {
  const m = MODE_INFO[s.mode];
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines = [`模式 ${m.code} · ${m.zh} ${m.en}`];
  if (s.mode === "multispectral") lines.push(`波段风格：${SPECTRAL_INFO[s.spectral]}`);
  if (s.mode === "polarization") lines.push(`虚拟偏振片 ${s.polarAngle}° · ${s.polarView === "aop" ? "AoP/DoLP 伪彩" : "偏振片视图"} · 反光增强 ${pct(s.glare)}`);
  if (s.mode === "compound") lines.push(`复眼 ${s.layout === "honeycomb" ? "蜂窝" : s.layout === "windows" ? "多视窗" : "径向"} · 密度 ${s.hexDensity} · 透镜 ${pct(s.hexSize)}${s.midband ? " · 中带" : ""}${s.dynamic ? " · 动态" : ""}`);
  if (s.mode === "hyper") lines.push(`边缘 ${pct(s.edges)} · 纹理 ${pct(s.texture)} · 运动 ${pct(s.motion)} · HDR ${pct(s.hdr)}`);
  lines.push(`强度 ${pct(s.intensity)} · 亮度 ${s.brightness >= 0 ? "+" : ""}${s.brightness.toFixed(2)} · 对比度 ${s.contrast.toFixed(2)} · 饱和度 ${s.saturation.toFixed(2)}`);
  lines.push(`通道增益 R ${s.gainR.toFixed(2)} · G ${s.gainG.toFixed(2)} · B ${s.gainB.toFixed(2)}`);
  lines.push(m.note);
  const d = opts.date ?? new Date();
  return {
    time: d.toLocaleString("zh-CN", { hour12: false }),
    camera: opts.facing === "user" ? "前置摄像头" : "后置摄像头",
    resolution: `${opts.width}×${opts.height}`,
    lines,
  };
}

/** Saves through the share sheet where files can be shared (phones: save to Photos), else downloads. */
export async function saveFile(file: File): Promise<"shared" | "downloaded" | "cancelled"> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare && nav.share) {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: file.name });
        return "shared";
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      /* fall back to a download */
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
