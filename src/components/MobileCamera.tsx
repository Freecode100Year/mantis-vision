// Phone layout, like a camera app: the picture fills the whole screen and the
// controls float over it. Settings and scene data slide up from the bottom
// only when asked for.
import type { ReactNode } from "react";
import type { CameraState } from "../hooks/useCamera";
import type { EngineInfo } from "../hooks/useVisionEngine";
import { MODE_INFO, type VisionMode } from "../lib/settings";
import type { CaptureKind } from "./CaptureBar";

const ORDER: VisionMode[] = ["multispectral", "polarization", "compound", "hyper"];
const TONE: Record<VisionMode, string> = { multispectral: "#ff9a3c", polarization: "#a46bff", compound: "#2ee6d6", hyper: "#d7e3e6" };

export type Sheet = "none" | "controls" | "data";

export function MobileCamera(props: {
  viewport: ReactNode;
  camera: CameraState;
  info: EngineInfo;
  mode: VisionMode;
  onMode: (m: VisionMode) => void;
  kind: CaptureKind;
  onKind: (k: CaptureKind) => void;
  onShutter: () => void;
  onFlip: () => void;
  recording: boolean;
  elapsed: number;
  thumb: string | null;
  onThumb: () => void;
  onRaw: (on: boolean) => void;
  live: boolean;
  videoSupported: boolean;
  lowPower: boolean;
  onLowPower: (v: boolean) => void;
  sheet: Sheet;
  onSheet: (s: Sheet) => void;
  sheetContent: ReactNode;
  message?: string | null;
}) {
  const { camera, info, mode, kind, recording, sheet } = props;
  const m = MODE_INFO[mode];
  const mmss = `${String(Math.floor(props.elapsed / 60)).padStart(2, "0")}:${String(Math.floor(props.elapsed % 60)).padStart(2, "0")}`;
  // Blur over a full-screen live canvas is costly to composite; low-power mode drops it.
  const blur = props.lowPower ? "" : "backdrop-blur-md";
  const chip = `rounded-full border border-white/15 bg-black/55 px-3 py-1.5 font-mono text-[11px] ${blur}`;

  return (
    <div className="fixed inset-0 overflow-hidden bg-black text-ink">
      <div className="absolute inset-0">{props.viewport}</div>

      {/* Top: status and the two panels */}
      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-3 pb-8">
        <div className="pointer-events-auto mt-2 flex items-center justify-between gap-2">
          <span className={`${chip} flex items-center gap-1.5`}>
            <span className={`h-1.5 w-1.5 rounded-full ${props.live ? "rec-dot bg-cyan" : "bg-dim"}`} />
            {recording ? <span className="text-amber">REC {mmss}</span> : <span>{info.fps ? `${info.fps.toFixed(0)} FPS` : "MANTIS"}</span>}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => props.onLowPower(!props.lowPower)} className={`${chip} ${props.lowPower ? "text-amber" : "text-dim"}`} aria-pressed={props.lowPower}>
              ECO
            </button>
            <button type="button" onClick={() => props.onSheet(sheet === "data" ? "none" : "data")} className={`${chip} ${sheet === "data" ? "text-cyan" : ""}`} aria-pressed={sheet === "data"}>
              数据
            </button>
            <button type="button" onClick={() => props.onSheet(sheet === "controls" ? "none" : "controls")} className={`${chip} ${sheet === "controls" ? "text-cyan" : ""}`} aria-pressed={sheet === "controls"}>
              调节
            </button>
          </div>
        </div>
        <div className="mt-2 text-center font-mono text-[10px] tracking-[0.25em]">
          <span style={{ color: TONE[mode] }}>{m.code} · {m.en}</span>
          <span className="ml-2 rounded-sm border border-amber/60 bg-black/40 px-1.5 py-0.5 tracking-wider text-amber">算法模拟</span>
          {camera.width > 0 && <span className="ml-2 text-dim">{camera.width}×{camera.height}</span>}
        </div>
      </div>

      {/* Bottom: modes, photo / video, shutter */}
      <div className="safe-bottom absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent pt-10">
        {props.message && <p className="mb-1 px-4 text-center text-[11px] text-amber">{props.message}</p>}
        <nav className="flex justify-center gap-5 px-2 pb-2" aria-label="视觉模式">
          {ORDER.map((id) => (
            <button key={id} type="button" onClick={() => props.onMode(id)} aria-pressed={id === mode}
              className={`text-[13px] font-semibold tracking-wider transition-colors ${id === mode ? "" : "text-white/55"}`}
              style={id === mode ? { color: TONE[id] } : undefined}>
              {MODE_INFO[id].zh}
            </button>
          ))}
        </nav>
        <div className="flex justify-center gap-6 pb-3 font-mono text-[11px] tracking-[0.2em]">
          {(["photo", "video"] as const).map((k) => (
            <button key={k} type="button" disabled={recording || (k === "video" && !props.videoSupported)} onClick={() => props.onKind(k)}
              className={`${kind === k ? "text-amber" : "text-white/55"} disabled:opacity-40`}>
              {k === "photo" ? "照片" : "视频"}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between px-8 pb-2">
          <button type="button" onClick={props.onThumb} disabled={!props.thumb} aria-label="查看上一次拍摄"
            className="h-12 w-12 rounded-lg border-2 border-white/70 bg-black/40 bg-cover bg-center disabled:opacity-30"
            style={props.thumb ? { backgroundImage: `url(${props.thumb})` } : undefined} />
          <button type="button" onClick={props.onShutter} disabled={!props.live}
            aria-label={kind === "photo" ? "拍照" : recording ? "停止录像" : "开始录像"}
            className="relative h-[78px] w-[78px] rounded-full border-4 border-white p-1.5 disabled:opacity-40">
            <span className={`block h-full w-full transition-all ${kind === "video" ? (recording ? "scale-50 rounded-md bg-amber" : "rounded-full bg-amber") : "rounded-full bg-white active:scale-90"}`} />
          </button>
          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={props.onFlip} disabled={recording} aria-label="切换前后摄像头"
              className={`flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-black/55 text-xl ${blur} disabled:opacity-40`}>
              ⟲
            </button>
          </div>
        </div>
        <div className="flex justify-center pb-1">
          <button type="button" aria-label="按住查看原始画面"
            onPointerDown={(e) => { e.preventDefault(); props.onRaw(true); }}
            onPointerUp={() => props.onRaw(false)} onPointerLeave={() => props.onRaw(false)} onPointerCancel={() => props.onRaw(false)}
            className="select-none rounded-full border border-white/20 bg-black/40 px-3 py-1 font-mono text-[10px] tracking-widest text-white/70 active:border-cyan active:text-cyan">
            按住看原图
          </button>
        </div>
      </div>

      {/* Slide-up sheet for settings or scene data */}
      {sheet !== "none" && (
        <div className="absolute inset-0 z-30 flex flex-col justify-end" onClick={() => props.onSheet("none")}>
          <div className={`safe-bottom max-h-[62vh] overflow-y-auto rounded-t-2xl border-t border-line px-3 pb-4 pt-2 ${props.lowPower ? "bg-void" : "bg-void/90 backdrop-blur-xl"}`} onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 -mx-3 mb-2 flex items-center justify-between bg-void/95 px-4 py-2">
              <span className="font-mono text-[11px] tracking-[0.25em] text-cyan">{sheet === "controls" ? "CONSOLE · 调节" : "DATA · 视觉数据"}</span>
              <button type="button" onClick={() => props.onSheet("none")} className="rounded-full border border-line px-3 py-1 text-[11px] text-dim">完成</button>
            </div>
            {props.sheetContent}
          </div>
        </div>
      )}
    </div>
  );
}
