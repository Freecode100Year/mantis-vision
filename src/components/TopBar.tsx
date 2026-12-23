import type { CameraState } from "../hooks/useCamera";
import type { EngineInfo } from "../hooks/useVisionEngine";

export function TopBar(props: {
  camera: CameraState;
  info: EngineInfo;
  lowPower: boolean;
  onLowPower: (v: boolean) => void;
  immersive: boolean;
  onImmersive: () => void;
}) {
  const { camera, info } = props;
  const live = camera.status === "live";
  const statusText = { idle: "STANDBY", starting: "INIT", live: "LIVE", paused: "PAUSED", error: "FAULT" }[camera.status];
  const statusColor = live ? "bg-cyan" : camera.status === "error" ? "bg-amber" : "bg-dim";
  return (
    <header className="safe-top flex items-center justify-between gap-3 border-b border-line bg-void/90 px-3 py-2 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
          <circle cx="16" cy="16" r="14" fill="none" stroke="#2ee6d6" strokeWidth="1" />
          <ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="#a46bff" strokeWidth="1" />
          <rect x="2" y="14.5" width="28" height="3" fill="#ff9a3c" opacity="0.8" />
          <circle cx="16" cy="16" r="3" fill="#2ee6d6" />
        </svg>
        <div className="leading-tight">
          <div className="font-mono text-sm font-semibold tracking-[0.3em] text-ink">MANTIS VISION</div>
          <div className="text-[10px] tracking-widest text-dim">螳螂虾仿生视觉相机 · 计算摄影实验平台</div>
        </div>
      </div>
      <div className="flex items-center gap-3 font-mono text-[10px]">
        <div className="hidden items-center gap-3 text-dim sm:flex">
          <span>{camera.facing === "user" ? "FRONT" : "REAR"}</span>
          <span>{camera.width && camera.height ? `${camera.width}×${camera.height}` : "—"}</span>
          <span className="text-cyan">{info.fps ? `${info.fps.toFixed(0)} FPS` : "— FPS"}</span>
        </div>
        <span className="flex items-center gap-1.5 border border-line px-2 py-1">
          <span className={`h-1.5 w-1.5 rounded-full ${statusColor} ${live ? "rec-dot" : ""}`} />
          {statusText}
        </span>
        <button
          type="button"
          onClick={() => props.onLowPower(!props.lowPower)}
          className={`border px-2 py-1 ${props.lowPower ? "border-amber text-amber" : "border-line text-dim"}`}
          title="低性能设备模式：降低分辨率、限制 30 帧"
          aria-pressed={props.lowPower}
        >
          ECO
        </button>
        <button type="button" onClick={props.onImmersive} className="border border-line px-2 py-1 text-dim" title="全屏相机模式" aria-pressed={props.immersive}>
          {props.immersive ? "EXIT" : "FULL"}
        </button>
      </div>
    </header>
  );
}
