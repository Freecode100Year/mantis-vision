import { useEffect, useMemo, useState } from "react";
import { canvasToFile, sideBySide } from "../lib/compose";
import { extensionFor, fileName, saveFile, type CaptureInfo, type PhotoFormat } from "../lib/media";
import type { VisionMode } from "../lib/settings";

export type Capture =
  | { kind: "photo"; mode: VisionMode; effect: HTMLCanvasElement; original: HTMLCanvasElement; info: CaptureInfo; date: Date }
  | { kind: "video"; mode: VisionMode; file: File; url: string; info: CaptureInfo };

type View = "effect" | "original" | "compare";

export function CaptureReview({ capture, onClose }: { capture: Capture; onClose: () => void }) {
  const [view, setView] = useState<View>("effect");
  const [format, setFormat] = useState<PhotoFormat>("image/jpeg");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const compare = useMemo(
    () => (capture.kind === "photo" ? sideBySide(capture.original, capture.effect, capture.info) : null),
    [capture],
  );
  // Preview encoded off the main thread's critical path (toBlob), shown as an object URL.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (capture.kind !== "photo") return;
    const c = view === "effect" ? capture.effect : view === "original" ? capture.original : compare!;
    let url: string | null = null;
    let cancelled = false;
    c.toBlob((b) => {
      if (!b || cancelled) return;
      url = URL.createObjectURL(b);
      setPreview(url);
    }, "image/jpeg", 0.85);
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [capture, view, compare]);

  const save = async (which: View | "video") => {
    setBusy(true);
    setMsg(null);
    try {
      let file: File;
      if (capture.kind === "video") file = capture.file;
      else {
        const c = which === "effect" ? capture.effect : which === "original" ? capture.original : compare!;
        file = await canvasToFile(c, format, fileName(which as "effect" | "original" | "compare", capture.mode, extensionFor(format), capture.date));
      }
      const r = await saveFile(file);
      setMsg(r === "shared" ? "已打开系统菜单：选「存储图像 / 保存到相册」即可保存。" : r === "downloaded" ? `已下载 ${file.name}` : "已取消");
    } catch (e) {
      setMsg("保存失败：" + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-void/95 backdrop-blur" role="dialog" aria-label="拍摄结果">
      <div className="safe-top flex items-center justify-between border-b border-line px-4 py-2">
        <span className="font-mono text-[11px] tracking-[0.25em] text-cyan">CAPTURE · {capture.kind === "photo" ? "照片" : "视频"}</span>
        <button type="button" onClick={onClose} className="border border-line px-3 py-1 font-mono text-[11px] text-dim">CLOSE 继续拍摄</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 lg:flex-row">
        <div className="flex min-h-0 flex-1 items-center justify-center">
          {capture.kind === "photo" ? (
            preview ? <img src={preview} alt="拍摄结果" className="max-h-[60vh] max-w-full border border-line object-contain lg:max-h-[78vh]" />
              : <div className="font-mono text-xs tracking-widest text-dim">RENDERING…</div>
          ) : (
            <video src={capture.url} controls playsInline className="max-h-[60vh] max-w-full border border-line lg:max-h-[78vh]" />
          )}
        </div>
        <aside className="flex w-full flex-col gap-3 lg:w-80">
          {capture.kind === "photo" && (
            <>
              <div className="grid grid-cols-3 gap-px border border-line bg-line text-xs">
                {(["effect", "original", "compare"] as const).map((v) => (
                  <button key={v} type="button" onClick={() => setView(v)} className={`py-2 ${view === v ? "bg-cyan/15 text-cyan" : "bg-panel text-dim"}`}>
                    {v === "effect" ? "特效图" : v === "original" ? "原图" : "并排比较"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-px border border-line bg-line font-mono text-[11px]">
                {(["image/jpeg", "image/png"] as const).map((f) => (
                  <button key={f} type="button" onClick={() => setFormat(f)} className={`py-1.5 ${format === f ? "bg-cyan/15 text-cyan" : "bg-panel text-dim"}`}>
                    {f === "image/jpeg" ? "JPEG" : "PNG"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" disabled={busy} onClick={() => save("effect")} className="bg-cyan py-2 text-xs font-semibold text-void disabled:opacity-50">保存特效图</button>
                <button type="button" disabled={busy} onClick={() => save("original")} className="border border-cyan py-2 text-xs text-cyan disabled:opacity-50">保存原图</button>
                <button type="button" disabled={busy} onClick={() => save("compare")} className="border border-violet py-2 text-xs text-violet disabled:opacity-50">保存并排图</button>
              </div>
            </>
          )}
          {capture.kind === "video" && (
            <button type="button" disabled={busy} onClick={() => save("video")} className="bg-cyan py-2 text-xs font-semibold text-void disabled:opacity-50">
              保存视频（{capture.file.type.includes("mp4") ? "MP4" : "WebM"}，{(capture.file.size / 1048576).toFixed(1)} MB）
            </button>
          )}
          {msg && <p className="text-[11px] text-amber">{msg}</p>}
          <section className="ticks border border-line bg-panel p-3">
            <h3 className="mb-1.5 font-mono text-[10px] tracking-[0.25em] text-cyan">CAPTURE DATA · 拍摄参数</h3>
            <dl className="space-y-0.5 text-[11px]">
              <div className="flex justify-between"><dt className="text-dim">时间</dt><dd className="font-mono">{capture.info.time}</dd></div>
              <div className="flex justify-between"><dt className="text-dim">摄像头</dt><dd>{capture.info.camera}</dd></div>
              <div className="flex justify-between"><dt className="text-dim">分辨率</dt><dd className="font-mono">{capture.info.resolution}</dd></div>
            </dl>
            <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-ink/90">
              {capture.info.lines.map((l, i) => <li key={i} className={i === capture.info.lines.length - 1 ? "text-amber" : ""}>{l}</li>)}
            </ul>
          </section>
          <p className="text-[10px] leading-relaxed text-dim">手机上点「保存」会打开系统菜单，选「存储图像」（iPhone）或「相册 / 图库」（安卓）即可存入相册。照片只在本机处理，不会上传。</p>
        </aside>
      </div>
    </div>
  );
}
