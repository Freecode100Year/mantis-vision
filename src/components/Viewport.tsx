import { useRef } from "react";
import { MODE_INFO, type Settings } from "../lib/settings";

export function Viewport(props: {
  canvasRef: (el: HTMLCanvasElement | null) => void;
  settings: Settings;
  onSplit: (v: number) => void;
  recording: boolean;
  elapsed: number;
  live: boolean;
  /** Phone camera layout: the floating controls show mode and recording themselves. */
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const { settings: s } = props;
  const box = useRef<HTMLDivElement>(null);
  const m = MODE_INFO[s.mode];
  const dragSplit = (e: React.PointerEvent) => {
    if (!s.compare || !box.current) return;
    const r = box.current.getBoundingClientRect();
    props.onSplit(Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)));
  };
  const mmss = `${String(Math.floor(props.elapsed / 60)).padStart(2, "0")}:${String(Math.floor(props.elapsed % 60)).padStart(2, "0")}`;
  return (
    <div
      ref={box}
      className="relative h-full w-full overflow-hidden bg-black"
      onPointerDown={(e) => { if (s.compare) { (e.target as Element).setPointerCapture?.(e.pointerId); dragSplit(e); } }}
      onPointerMove={(e) => { if (s.compare && e.buttons) dragSplit(e); }}
    >
      <canvas ref={props.canvasRef} className="absolute inset-0 h-full w-full" style={{ touchAction: s.compare ? "none" : "auto" }} aria-label="仿生视觉实时画面" />

      {/* Instrument HUD */}
      <div className="pointer-events-none absolute inset-0">
        {!props.compact && [["left-3 top-3", "border-l border-t"], ["right-3 top-3", "border-r border-t"], ["left-3 bottom-3", "border-b border-l"], ["right-3 bottom-3", "border-b border-r"]].map(([pos, b]) => (
          <span key={pos} className={`absolute ${pos} h-6 w-6 ${b} border-cyan/70`} />
        ))}
        <svg className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 opacity-60" viewBox="0 0 48 48" aria-hidden>
          <circle cx="24" cy="24" r="10" fill="none" stroke="#2ee6d6" strokeWidth="0.75" />
          <path d="M24 4v10M24 34v10M4 24h10M34 24h10" stroke="#2ee6d6" strokeWidth="0.75" />
        </svg>
        {!props.compact && <div className="absolute left-4 top-4 max-w-[70%] font-mono text-[10px] leading-relaxed">
          <div className="tracking-[0.25em] text-cyan">MODE {m.code} · {m.en}</div>
          <div className="mt-0.5 inline-block border border-amber/60 bg-black/50 px-1.5 py-0.5 tracking-wider text-amber">SIMULATION · 算法模拟</div>
        </div>}
        {props.recording && !props.compact && (
          <div className="absolute right-4 top-4 flex items-center gap-1.5 border border-amber/70 bg-black/60 px-2 py-0.5 font-mono text-[11px] text-amber">
            <span className="rec-dot h-2 w-2 rounded-full bg-amber" /> REC {mmss}
          </div>
        )}
        {s.compare && (
          <>
            <div className={`absolute left-4 font-mono text-[10px] tracking-widest text-ink/80 ${props.compact ? "top-28" : "bottom-4"}`}>ORIGINAL 原图</div>
            <div className={`absolute right-4 font-mono text-[10px] tracking-widest text-cyan ${props.compact ? "top-28" : "bottom-4"}`}>PROCESSED 处理图</div>
            <div
              className="absolute top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 border border-cyan bg-black/70 text-center font-mono text-[10px] leading-8 text-cyan"
              style={{ left: `${s.split * 100}%` }}
            >
              ⇆
            </div>
          </>
        )}
        {props.live && !props.recording && (
          <div className="absolute inset-x-0 top-0 h-full overflow-hidden opacity-[0.07]">
            <div className="scanline h-1/3 w-full bg-gradient-to-b from-transparent via-cyan to-transparent" />
          </div>
        )}
      </div>
      {props.children}
    </div>
  );
}
