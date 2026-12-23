export type CaptureKind = "photo" | "video";

export function CaptureBar(props: {
  kind: CaptureKind;
  onKind: (k: CaptureKind) => void;
  onShutter: () => void;
  onFlip: () => void;
  recording: boolean;
  thumb: string | null;
  onThumb: () => void;
  onRaw: (on: boolean) => void;
  disabled: boolean;
  videoSupported: boolean;
}) {
  const { kind, recording } = props;
  return (
    <div className="flex items-center justify-between gap-4 px-4">
      <button
        type="button"
        onClick={props.onThumb}
        disabled={!props.thumb}
        className="h-12 w-12 shrink-0 border border-line bg-panel bg-cover bg-center disabled:opacity-30"
        style={props.thumb ? { backgroundImage: `url(${props.thumb})` } : undefined}
        aria-label="查看上一次拍摄"
      />
      <div className="flex flex-col items-center gap-2">
        <div className="flex gap-px border border-line bg-line font-mono text-[10px] tracking-widest">
          {(["photo", "video"] as const).map((k) => (
            <button
              key={k}
              type="button"
              disabled={recording || (k === "video" && !props.videoSupported)}
              onClick={() => props.onKind(k)}
              className={`px-3 py-1 ${kind === k ? "bg-cyan/15 text-cyan" : "bg-void text-dim"} disabled:opacity-40`}
            >
              {k === "photo" ? "PHOTO 拍照" : "VIDEO 录像"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={props.onShutter}
          disabled={props.disabled}
          aria-label={kind === "photo" ? "拍照" : recording ? "停止录像" : "开始录像"}
          className="relative h-[74px] w-[74px] rounded-full border-2 border-ink/80 p-1.5 disabled:opacity-40"
        >
          <span className="absolute inset-[-7px] rounded-full border border-cyan/40" />
          <span
            className={`block h-full w-full transition-all ${
              kind === "video" ? (recording ? "scale-50 rounded-sm bg-amber" : "rounded-full bg-amber") : "rounded-full bg-ink active:scale-90"
            }`}
          />
        </button>
      </div>
      <div className="flex flex-col items-center gap-2">
        <button type="button" onClick={props.onFlip} disabled={recording} className="h-10 w-12 border border-line font-mono text-[10px] text-dim disabled:opacity-40" aria-label="切换前后摄像头">
          ⟲ CAM
        </button>
        <button
          type="button"
          onPointerDown={(e) => { e.preventDefault(); props.onRaw(true); }}
          onPointerUp={() => props.onRaw(false)}
          onPointerLeave={() => props.onRaw(false)}
          onPointerCancel={() => props.onRaw(false)}
          className="h-8 w-12 select-none border border-line font-mono text-[9px] text-dim active:border-cyan active:text-cyan"
          aria-label="按住查看原始画面"
        >
          HOLD 原图
        </button>
      </div>
    </div>
  );
}
