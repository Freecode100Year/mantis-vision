import type { CameraState } from "../hooks/useCamera";
import type { EngineInfo } from "../hooks/useVisionEngine";
import { MODE_INFO, type Settings } from "../lib/settings";
import type { SceneStats } from "../lib/stats";
import { Panel, Readout } from "./ui";

function Histogram({ data }: { data: number[] }) {
  const w = 220, h = 54, bw = w / data.length;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" aria-label="亮度直方图">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={w * f} x2={w * f} y1={0} y2={h} stroke="#15232b" strokeWidth="1" />)}
      {data.map((v, i) => {
        const bh = Math.max(1, v * (h - 2));
        const color = i < 11 ? "#a46bff" : i < 22 ? "#2ee6d6" : "#ff9a3c";
        return <rect key={i} x={i * bw + 0.5} y={h - bh} width={bw - 1} height={bh} fill={color} opacity={0.75} />;
      })}
    </svg>
  );
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="py-1">
      <div className="flex justify-between text-[10px] text-dim"><span>{label}</span><span className="font-mono text-ink">{(value * 100).toFixed(1)}%</span></div>
      <div className="mt-1 h-1 bg-line"><div className="h-1" style={{ width: `${Math.min(100, value * 100)}%`, background: tone }} /></div>
    </div>
  );
}

export function DataPanel({ stats, info, camera, settings }: { stats: SceneStats | null; info: EngineInfo; camera: CameraState; settings: Settings }) {
  const m = MODE_INFO[settings.mode];
  return (
    <div className="flex flex-col gap-3">
      <Panel title="SENSOR · 传感器" tag="REAL">
        <Readout label="摄像头" value={camera.facing === "user" ? "前置" : "后置"} />
        <Readout label="采集分辨率" value={camera.width ? `${camera.width}×${camera.height}` : "—"} />
        <Readout label="真实数据" value="RGB 三通道" tone="cyan" />
        <p className="mt-1.5 text-[10px] leading-relaxed text-dim">手机摄像头只记录可见光的红、绿、蓝三个宽波段，带红外截止滤镜，没有偏振滤镜。</p>
      </Panel>
      <Panel title="SCENE · 场景分析" tag="GPU→WORKER">
        {stats ? (
          <>
            <Histogram data={stats.histogram} />
            <div className="mt-1">
              <Readout label="平均亮度" value={(stats.meanLuma * 100).toFixed(1)} unit="%" />
              <Readout label="对比度 σ" value={stats.contrast.toFixed(3)} />
              <Readout label="动态范围" value={stats.dynamicRangeEv.toFixed(1)} unit="EV" tone="cyan" />
              <Readout label="高光溢出" value={(stats.clippedHighlights * 100).toFixed(1)} unit="%" tone={stats.clippedHighlights > 0.05 ? "amber" : "ink"} />
              <Readout label="主导影调" value={stats.dominant} />
            </div>
            <Meter label="运动区域" value={stats.motion} tone="#ff9a3c" />
            <Meter label="边缘密度" value={stats.edgeDensity} tone="#2ee6d6" />
          </>
        ) : (
          <p className="py-4 text-center font-mono text-[10px] text-dim">AWAITING SIGNAL</p>
        )}
      </Panel>
      <Panel title="PIPELINE · 处理" tag="SIM">
        <Readout label="视觉模式" value={`${m.code} ${m.zh}`} tone="violet" />
        <Readout label="帧率" value={info.fps ? info.fps.toFixed(0) : "—"} unit="fps" tone="cyan" />
        <Readout label="渲染分辨率" value={info.renderWidth ? `${info.renderWidth}×${info.renderHeight}` : "—"} />
        <Readout label="自适应缩放" value={`${Math.round(info.scale * 100)}%`} />
        <Readout label="性能模式" value={settings.lowPower ? "低功耗 30fps" : "自动"} tone={settings.lowPower ? "amber" : "ink"} />
        <p className="mt-1.5 text-[10px] leading-relaxed text-amber/90">{m.note}</p>
      </Panel>
    </div>
  );
}
