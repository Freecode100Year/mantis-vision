import { memo } from "react";
import { MODE_INFO, type VisionMode } from "../lib/settings";

const ORDER: VisionMode[] = ["multispectral", "polarization", "compound", "hyper"];
const TONE: Record<VisionMode, string> = {
  multispectral: "#ff9a3c",
  polarization: "#a46bff",
  compound: "#2ee6d6",
  hyper: "#d7e3e6",
};

export const ModeBar = memo(function ModeBar({ mode, onChange }: { mode: VisionMode; onChange: (m: VisionMode) => void }) {
  return (
    <nav className="grid grid-cols-4 gap-px border border-line bg-line" aria-label="视觉模式">
      {ORDER.map((m) => {
        const info = MODE_INFO[m];
        const on = m === mode;
        return (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            aria-pressed={on}
            className={`relative px-1 py-2 text-center transition-colors ${on ? "bg-panel" : "bg-void hover:bg-panel/60"}`}
          >
            <span className="block font-mono text-[9px] tracking-[0.2em]" style={{ color: on ? TONE[m] : "#6d8189" }}>
              {info.code} · {info.en}
            </span>
            <span className={`mt-0.5 block text-xs ${on ? "text-ink" : "text-dim"}`}>{info.zh}</span>
            {on && <span className="absolute inset-x-3 bottom-0 h-px" style={{ background: TONE[m] }} />}
          </button>
        );
      })}
    </nav>
  );
});
