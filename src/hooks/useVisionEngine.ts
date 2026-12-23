import { useCallback, useEffect, useRef, useState } from "react";
import { Renderer, RendererError } from "../gl/Renderer";
import { QualityController } from "../lib/quality";
import type { Settings } from "../lib/settings";
import type { SceneStats } from "../lib/stats";
import StatsWorker from "../workers/stats.worker.ts?worker";

export interface EngineInfo {
  fps: number;
  scale: number;
  renderWidth: number;
  renderHeight: number;
}

/**
 * Runs the render loop: uploads camera frames, draws the processed view at an
 * adaptive resolution, and a few times a second sends the GPU's small analysis
 * buffer to a worker for statistics.
 */
export function useVisionEngine(opts: {
  canvas: HTMLCanvasElement | null;
  video: HTMLVideoElement | null;
  running: boolean;
  settings: Settings;
  mirror: boolean;
  raw: boolean;
}) {
  const { canvas, video, running } = opts;
  const rendererRef = useRef<Renderer | null>(null);
  const live = useRef(opts);
  live.current = opts;
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<EngineInfo>({ fps: 0, scale: 1, renderWidth: 0, renderHeight: 0 });
  const [stats, setStats] = useState<SceneStats | null>(null);
  const quality = useRef(new QualityController(opts.settings.lowPower));

  useEffect(() => { quality.current.setLowPower(opts.settings.lowPower); }, [opts.settings.lowPower]);

  // Renderer lifetime follows the canvas.
  useEffect(() => {
    if (!canvas) return;
    try {
      rendererRef.current = new Renderer(canvas);
      setError(null);
    } catch (e) {
      setError(e instanceof RendererError ? e.message : "显卡初始化失败：" + String(e));
    }
    return () => { rendererRef.current?.dispose(); rendererRef.current = null; };
  }, [canvas]);

  // Render loop.
  useEffect(() => {
    const r = rendererRef.current;
    if (!running || !r || !video || !canvas) return;
    let raf = 0;
    let lastInfo = 0;
    const t0 = performance.now();
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const q = quality.current;
      if (!q.shouldRender(t)) return;
      if (!r.upload(video)) return;
      const scale = q.frame(t);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(2, rect.width * dpr * scale);
      const h = Math.max(2, rect.height * dpr * scale);
      const o = live.current;
      r.draw(video, o.settings, { width: w, height: h, pxScale: dpr * scale, mirror: o.mirror, cover: true, raw: o.raw, time: (t - t0) / 1000 });
      if (t - lastInfo > 500) {
        lastInfo = t;
        setInfo({ fps: q.fps, scale, renderWidth: Math.round(w), renderHeight: Math.round(h) });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, video, canvas]);

  // Statistics worker: 3 times a second, 160x120 pixels — never full frames.
  useEffect(() => {
    if (!running) return;
    const worker = new StatsWorker();
    worker.onmessage = (e: MessageEvent<SceneStats>) => setStats(e.data);
    const id = window.setInterval(() => {
      const px = rendererRef.current?.readAnalysis();
      if (px) worker.postMessage(px.buffer, [px.buffer]);
    }, 333);
    return () => { clearInterval(id); worker.terminate(); };
  }, [running]);

  /** Renders the current camera frame at full camera resolution (photos). */
  const capture = useCallback((settings: Settings): { effect: ImageData; original: HTMLCanvasElement } | null => {
    const r = rendererRef.current;
    const v = live.current.video;
    if (!r || !v || !v.videoWidth) return null;
    r.upload(v);
    const limit = Math.min(r.maxSize, 4096);
    const k = Math.min(1, limit / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
    const cssW = canvas?.getBoundingClientRect().width || w;
    const effect = r.capture(v, { ...settings, compare: false }, {
      width: w, height: h, pxScale: Math.max(1, w / cssW), mirror: live.current.mirror, cover: false, time: performance.now() / 1000,
    });
    const original = document.createElement("canvas");
    original.width = w;
    original.height = h;
    const ctx = original.getContext("2d")!;
    if (live.current.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, w, h);
    return { effect, original };
  }, [canvas]);

  return { error, info, stats, capture };
}
