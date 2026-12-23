import { memo } from "react";
import { SPECTRAL_INFO, type Settings } from "../lib/settings";
import { Panel, Segmented, Slider, Toggle } from "./ui";

type Set = <K extends keyof Settings>(k: K, v: Settings[K]) => void;
const pct = (v: number) => `${Math.round(v * 100)}%`;

function ModeControls({ s, set }: { s: Settings; set: Set }) {
  switch (s.mode) {
    case "multispectral":
      return (
        <>
          <Segmented label="伪波段风格" value={s.spectral} onChange={(v) => set("spectral", v)}
            options={[{ value: "ir", label: "红外风格" }, { value: "uv", label: "紫外风格" }, { value: "false", label: "多光谱伪彩" }]} />
          <p className="pt-1 text-[10px] leading-relaxed text-dim">{SPECTRAL_INFO[s.spectral]}：由 RGB 推算的伪波段，用颜色映射区分材质与表面，不是真实的紫外 / 红外测量。</p>
        </>
      );
    case "polarization":
      return (
        <>
          <Segmented label="虚拟偏振片角度" value={s.polarAngle} onChange={(v) => set("polarAngle", v)}
            options={[{ value: 0, label: "0°" }, { value: 45, label: "45°" }, { value: 90, label: "90°" }, { value: 135, label: "135°" }]} />
          <Segmented label="显示" value={s.polarView} onChange={(v) => set("polarView", v)}
            options={[{ value: "filter", label: "偏振片视图" }, { value: "aop", label: "AoP / DoLP 伪彩" }]} />
          <Slider label="反光区域增强" value={s.glare} min={0} max={1} onChange={(v) => set("glare", v)} format={pct} accent="violet" />
          <p className="pt-1 text-[10px] leading-relaxed text-dim">偏振角由亮度梯度推算，偏振度由反光与边缘推算，再按马吕斯定律模拟偏振片。不是真实偏振传感器数据。</p>
        </>
      );
    case "compound":
      return (
        <>
          <Segmented label="复眼布局" value={s.layout} onChange={(v) => set("layout", v)}
            options={[{ value: "honeycomb", label: "蜂窝" }, { value: "windows", label: "多视窗" }, { value: "radial", label: "径向" }]} />
          <Slider label="复眼密度（短边小眼数）" value={s.hexDensity} min={8} max={80} step={1} onChange={(v) => set("hexDensity", v)} format={(v) => v.toFixed(0)} />
          <Slider label="小眼大小（透镜填充）" value={s.hexSize} min={0.5} max={1} onChange={(v) => set("hexSize", v)} format={pct} />
          <Toggle label="中带（螳螂虾特有的六排小眼）" checked={s.midband} onChange={(v) => set("midband", v)} />
          <Toggle label="动态复眼（扫视与呼吸）" checked={s.dynamic} onChange={(v) => set("dynamic", v)} />
        </>
      );
    case "hyper":
      return (
        <>
          <Slider label="局部边缘增强" value={s.edges} min={0} max={1} onChange={(v) => set("edges", v)} format={pct} />
          <Slider label="纹理分析" value={s.texture} min={0} max={1} onChange={(v) => set("texture", v)} format={pct} accent="violet" />
          <Slider label="运动检测" value={s.motion} min={0} max={1} onChange={(v) => set("motion", v)} format={pct} accent="amber" />
          <Slider label="高动态范围风格" value={s.hdr} min={0} max={1} onChange={(v) => set("hdr", v)} format={pct} />
        </>
      );
  }
}

// Memoized: re-renders only when settings change, not on the twice-a-second status updates.
export const ControlPanel = memo(function ControlPanel({ s, set, onReset }: { s: Settings; set: Set; onReset: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Panel title="MODE PARAMETERS · 模式参数" tag={s.mode.toUpperCase()}>
        <ModeControls s={s} set={set} />
      </Panel>
      <Panel title="IMAGE · 图像" tag="ALL MODES">
        <Slider label="视觉强度" value={s.intensity} min={0} max={1} onChange={(v) => set("intensity", v)} format={pct} />
        <Slider label="亮度" value={s.brightness} min={-0.5} max={0.5} onChange={(v) => set("brightness", v)} />
        <Slider label="对比度" value={s.contrast} min={0.5} max={2} onChange={(v) => set("contrast", v)} />
        <Slider label="饱和度" value={s.saturation} min={0} max={2} onChange={(v) => set("saturation", v)} />
      </Panel>
      <Panel title="CHANNELS · 色彩通道" tag="GAIN">
        <Slider label="R 通道" value={s.gainR} min={0} max={2} onChange={(v) => set("gainR", v)} accent="amber" />
        <Slider label="G 通道" value={s.gainG} min={0} max={2} onChange={(v) => set("gainG", v)} />
        <Slider label="B 通道" value={s.gainB} min={0} max={2} onChange={(v) => set("gainB", v)} accent="violet" />
      </Panel>
      <Panel title="COMPARE · 对比" tag="A|B">
        <Toggle label="原图 | 处理图 分屏对比（拖动画面调整分割线）" checked={s.compare} onChange={(v) => set("compare", v)} />
        <button type="button" onClick={onReset} className="mt-2 w-full border border-line py-1.5 font-mono text-[11px] tracking-widest text-dim hover:border-cyan hover:text-cyan">
          RESET · 恢复默认参数
        </button>
      </Panel>
    </div>
  );
});
