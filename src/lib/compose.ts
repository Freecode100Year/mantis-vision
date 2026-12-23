// Builds the downloadable images for a capture (browser canvas APIs).
import type { CaptureInfo, PhotoFormat } from "./media";

export function imageDataToCanvas(img: ImageData): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c;
}

/** Original and processed side by side, with the capture parameters printed underneath. */
export function sideBySide(original: HTMLCanvasElement, effect: HTMLCanvasElement, info: CaptureInfo): HTMLCanvasElement {
  const h = Math.min(original.height, 1440);
  const w = Math.round((original.width / original.height) * h);
  const gap = Math.round(h * 0.01);
  const lineH = Math.max(18, Math.round(h * 0.024));
  const footer = Math.round(lineH * (info.lines.length + 3.2));
  const c = document.createElement("canvas");
  c.width = w * 2 + gap;
  c.height = h + footer;
  const g = c.getContext("2d")!;
  g.fillStyle = "#030507";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(original, 0, 0, w, h);
  g.drawImage(effect, w + gap, 0, w, h);
  const label = (text: string, x: number, color: string) => {
    g.font = `600 ${lineH}px ui-monospace, Menlo, monospace`;
    const tw = g.measureText(text).width;
    g.fillStyle = "rgba(3,5,7,0.75)";
    g.fillRect(x + lineH * 0.6, lineH * 0.6, tw + lineH * 0.8, lineH * 1.5);
    g.fillStyle = color;
    g.fillText(text, x + lineH, lineH * 1.75);
  };
  label("ORIGINAL 原图 · REAL RGB", 0, "#d7e3e6");
  label("PROCESSED 处理图 · SIMULATION", w + gap, "#2ee6d6");
  let y = h + lineH * 1.5;
  g.font = `600 ${lineH}px ui-monospace, Menlo, monospace`;
  g.fillStyle = "#2ee6d6";
  g.fillText(`MANTIS VISION · ${info.time} · ${info.camera} · ${info.resolution}`, lineH, y);
  g.font = `${Math.round(lineH * 0.85)}px system-ui, "PingFang SC", "Noto Sans CJK SC", sans-serif`;
  for (const [i, line] of info.lines.entries()) {
    y += lineH * 1.05;
    g.fillStyle = i === info.lines.length - 1 ? "#ff9a3c" : "#9fb1b7";
    g.fillText(line, lineH, y);
  }
  return c;
}

export function canvasToFile(c: HTMLCanvasElement, format: PhotoFormat, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(new File([b], name, { type: format, lastModified: Date.now() })) : reject(new Error("图片编码失败"))), format, 0.93);
  });
}
