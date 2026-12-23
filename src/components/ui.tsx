import type { ReactNode } from "react";

export function Panel({ title, tag, children, className = "" }: { title: string; tag?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`ticks border border-line bg-panel/80 backdrop-blur-sm ${className}`}>
      <header className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <h2 className="font-mono text-[10px] tracking-[0.25em] text-cyan">{title}</h2>
        {tag && <span className="font-mono text-[9px] tracking-widest text-dim">{tag}</span>}
      </header>
      <div className="px-3 py-2.5">{children}</div>
    </section>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  accent?: "cyan" | "violet" | "amber";
}) {
  const { label, value, min, max, step = 0.01, onChange, format = (v) => v.toFixed(2), accent = "cyan" } = props;
  const pct = ((value - min) / (max - min)) * 100;
  const color = accent === "violet" ? "var(--color-violet)" : accent === "amber" ? "var(--color-amber)" : "var(--color-cyan)";
  return (
    <label className="block py-1">
      <span className="flex justify-between text-[11px] text-dim">
        <span>{label}</span>
        <span className="font-mono text-ink">{format(value)}</span>
      </span>
      <input
        className="lab-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--acc" as string]: color, ["--pct" as string]: `${pct}%` }}
      />
    </label>
  );
}

export function Segmented<T extends string | number>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="py-1">
      {props.label && <div className="mb-1 text-[11px] text-dim">{props.label}</div>}
      <div className="grid gap-px border border-line bg-line" style={{ gridTemplateColumns: `repeat(${props.options.length}, minmax(0, 1fr))` }}>
        {props.options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => props.onChange(o.value)}
            className={`px-1 py-1.5 text-[11px] transition-colors ${o.value === props.value ? "bg-cyan/15 text-cyan" : "bg-panel text-dim hover:text-ink"}`}
            aria-pressed={o.value === props.value}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between py-1.5 text-[11px]" aria-pressed={checked}>
      <span className="text-dim">{label}</span>
      <span className={`relative h-4 w-8 border ${checked ? "border-cyan bg-cyan/20" : "border-line bg-void"}`}>
        <span className={`absolute top-0.5 h-2.5 w-2.5 transition-all ${checked ? "left-4 bg-cyan" : "left-0.5 bg-dim"}`} />
      </span>
    </button>
  );
}

export function Readout({ label, value, unit, tone = "ink" }: { label: string; value: string; unit?: string; tone?: "ink" | "cyan" | "violet" | "amber" }) {
  const color = { ink: "text-ink", cyan: "text-cyan", violet: "text-violet", amber: "text-amber" }[tone];
  return (
    <div className="flex items-baseline justify-between border-b border-line/60 py-1 last:border-0">
      <span className="text-[10px] tracking-wider text-dim">{label}</span>
      <span className={`font-mono text-xs ${color}`}>
        {value}
        {unit && <span className="ml-0.5 text-[10px] text-dim">{unit}</span>}
      </span>
    </div>
  );
}
