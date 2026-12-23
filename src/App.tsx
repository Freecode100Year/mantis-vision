import { useCallback, useEffect, useState } from "react";
import { CaptureBar, type CaptureKind } from "./components/CaptureBar";
import { CaptureReview, type Capture } from "./components/CaptureReview";
import { ControlPanel } from "./components/ControlPanel";
import { DataPanel } from "./components/DataPanel";
import { ModeBar } from "./components/ModeBar";
import { StartScreen } from "./components/StartScreen";
import { TopBar } from "./components/TopBar";
import { Viewport } from "./components/Viewport";
import { useCamera } from "./hooks/useCamera";
import { useRecorder } from "./hooks/useRecorder";
import { useVisionEngine } from "./hooks/useVisionEngine";
import { imageDataToCanvas } from "./lib/compose";
import { describeCapture } from "./lib/media";
import { loadSettings, resetSettings, saveSettings, type Settings } from "./lib/settings";

function thumbnail(c: HTMLCanvasElement): string {
  const t = document.createElement("canvas");
  const k = 120 / Math.max(c.width, c.height);
  t.width = Math.round(c.width * k);
  t.height = Math.round(c.height * k);
  t.getContext("2d")!.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL("image/jpeg", 0.8);
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [raw, setRaw] = useState(false);
  const [kind, setKind] = useState<CaptureKind>("photo");
  const [review, setReview] = useState<Capture | null>(null);
  const [last, setLast] = useState<Capture | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [immersive, setImmersive] = useState(false);
  const [sheet, setSheet] = useState<"none" | "controls" | "data">("none");
  const [flash, setFlash] = useState(false);

  const camera = useCamera();
  const cam = camera.state;
  const live = cam.status === "live";
  const mirror = cam.facing === "user";
  const engine = useVisionEngine({ canvas, video: camera.video, running: live, settings, mirror, raw });
  const recorder = useRecorder(canvas, settings.mode);

  useEffect(() => saveSettings(settings), [settings]);

  const set = useCallback(<K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v })), []);

  const takePhoto = useCallback(() => {
    const shot = engine.capture(settings);
    if (!shot) return;
    setFlash(true);
    setTimeout(() => setFlash(false), 120);
    const effect = imageDataToCanvas(shot.effect);
    const date = new Date();
    const info = describeCapture(settings, { facing: cam.facing, width: effect.width, height: effect.height, date });
    const c: Capture = { kind: "photo", mode: settings.mode, effect, original: shot.original, info, date };
    setThumb(thumbnail(effect));
    setLast((prev) => { if (prev?.kind === "video") URL.revokeObjectURL(prev.url); return c; });
    setReview(c);
  }, [engine, settings, cam.facing]);

  const toggleRecording = useCallback(async () => {
    if (!recorder.recording) { recorder.start(); return; }
    const file = await recorder.stop();
    if (!file) return;
    const info = describeCapture(settings, { facing: cam.facing, width: engine.info.renderWidth, height: engine.info.renderHeight });
    const c: Capture = { kind: "video", mode: settings.mode, file, url: URL.createObjectURL(file), info };
    if (canvas) setThumb(thumbnail(canvas));
    setLast((prev) => { if (prev?.kind === "video") URL.revokeObjectURL(prev.url); return c; });
    setReview(c);
  }, [recorder, settings, cam.facing, engine.info, canvas]);

  const toggleImmersive = useCallback(async () => {
    const el = document.documentElement;
    if (!immersive) {
      setImmersive(true);
      try { if (el.requestFullscreen && !document.fullscreenElement) await el.requestFullscreen({ navigationUI: "hide" }); } catch { /* iPhone Safari: CSS-only full screen */ }
    } else {
      setImmersive(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    }
  }, [immersive]);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setImmersive(false); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const showStart = cam.status === "idle" || cam.status === "starting" || cam.status === "error" || !!engine.error;
  const error = engine.error ?? cam.error;

  return (
    <div className="flex h-full flex-col bg-void text-ink">
      {!immersive && (
        <TopBar camera={cam} info={engine.info} lowPower={settings.lowPower} onLowPower={(v) => set("lowPower", v)} immersive={immersive} onImmersive={toggleImmersive} />
      )}
      <div className="flex min-h-0 flex-1">
        {!immersive && (
          <aside className="lab-grid hidden w-72 shrink-0 overflow-y-auto border-r border-line p-3 lg:block">
            <DataPanel stats={engine.stats} info={engine.info} camera={cam} settings={settings} />
          </aside>
        )}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <Viewport canvasRef={setCanvas} settings={settings} onSplit={(v) => set("split", v)} recording={recorder.recording} elapsed={recorder.elapsed} live={live}>
              {immersive && (
                <button type="button" onClick={toggleImmersive} className="safe-top absolute right-3 top-3 border border-line bg-black/60 px-2 py-1 font-mono text-[10px] text-dim">
                  EXIT 退出全屏
                </button>
              )}
              {cam.status === "paused" && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 font-mono text-xs tracking-widest text-dim">PAUSED · 页面在后台，摄像头已释放</div>
              )}
              {flash && <div className="pointer-events-none absolute inset-0 bg-white/70" />}
            </Viewport>
          </div>
          <div className="safe-bottom space-y-2 border-t border-line bg-void px-2 pt-2">
            <ModeBar mode={settings.mode} onChange={(m) => set("mode", m)} />
            <CaptureBar
              kind={kind}
              onKind={setKind}
              onShutter={kind === "photo" ? takePhoto : toggleRecording}
              onFlip={camera.flip}
              recording={recorder.recording}
              thumb={thumb}
              onThumb={() => last && setReview(last)}
              onRaw={setRaw}
              disabled={!live}
              videoSupported={recorder.supported}
            />
            {recorder.error && <p className="text-center text-[11px] text-amber">{recorder.error}</p>}
            {!immersive && (
              <div className="lg:hidden">
                <div className="grid grid-cols-2 gap-px border border-line bg-line font-mono text-[10px] tracking-widest">
                  {(["controls", "data"] as const).map((k) => (
                    <button key={k} type="button" onClick={() => setSheet((s) => (s === k ? "none" : k))} className={`py-1.5 ${sheet === k ? "bg-cyan/15 text-cyan" : "bg-void text-dim"}`}>
                      {k === "controls" ? "CONSOLE 控制台" : "DATA 视觉数据"} {sheet === k ? "▾" : "▴"}
                    </button>
                  ))}
                </div>
                {sheet !== "none" && (
                  <div className="max-h-[42vh] overflow-y-auto py-2">
                    {sheet === "controls" ? (
                      <ControlPanel s={settings} set={set} onReset={() => setSettings((s) => resetSettings(s))} />
                    ) : (
                      <DataPanel stats={engine.stats} info={engine.info} camera={cam} settings={settings} />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
        {!immersive && (
          <aside className="lab-grid hidden w-80 shrink-0 overflow-y-auto border-l border-line p-3 lg:block">
            <ControlPanel s={settings} set={set} onReset={() => setSettings((s) => resetSettings(s))} />
          </aside>
        )}
      </div>
      {showStart && <StartScreen onStart={camera.start} error={error} busy={cam.status === "starting"} />}
      {review && <CaptureReview capture={review} onClose={() => setReview(null)} />}
    </div>
  );
}
