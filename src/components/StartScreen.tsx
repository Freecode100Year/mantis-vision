export function StartScreen({ onStart, error, busy }: { onStart: () => void; error: string | null; busy: boolean }) {
  return (
    <div className="lab-grid absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-void/95 p-5">
      <div className="ticks w-full max-w-lg border border-line bg-panel/90 p-6">
        <div className="font-mono text-[10px] tracking-[0.35em] text-cyan">BIO-OPTICS LAB · 生物视觉实验</div>
        <h1 className="mt-2 font-mono text-3xl font-semibold tracking-[0.2em] text-ink">MANTIS VISION</h1>
        <p className="mt-1 text-sm text-dim">螳螂虾仿生视觉相机</p>
        <p className="mt-4 text-[13px] leading-relaxed text-ink/90">
          螳螂虾的复眼有十几种感光细胞，能分辨紫外光与偏振光，眼睛中间还有一条专门的「中带」。本平台用手机摄像头与显卡实时计算，模拟这种完全不同于人眼的视觉。
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
          {[["A", "多光谱", "#ff9a3c"], ["B", "偏振", "#a46bff"], ["C", "复眼", "#2ee6d6"], ["D", "超视觉", "#d7e3e6"]].map(([c, n, col]) => (
            <div key={c} className="border border-line px-2 py-1.5">
              <span className="font-mono" style={{ color: col }}>MODE {c}</span> <span className="text-ink">{n}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 border-l-2 border-amber bg-amber/5 px-3 py-2 text-[11px] leading-relaxed text-amber/90">
          真实能力与算法模拟：手机摄像头只记录可见光的红、绿、蓝三个通道。画面里的「紫外」「红外」「偏振」都是由这三个通道推算的视觉模拟，不是真实测量。
        </div>
        <p className="mt-3 text-[11px] text-dim">所有画面只在本机处理，不上传、不存储、不需要账号。</p>
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          className="mt-5 w-full bg-cyan py-3 font-mono text-sm font-semibold tracking-[0.25em] text-void disabled:opacity-50"
        >
          {busy ? "INITIALIZING…" : error ? "RETRY · 重试" : "START · 授权摄像头"}
        </button>
        {error && <p className="mt-3 border border-amber/50 px-3 py-2 text-[12px] leading-relaxed text-amber" role="alert">{error}</p>}
      </div>
    </div>
  );
}
