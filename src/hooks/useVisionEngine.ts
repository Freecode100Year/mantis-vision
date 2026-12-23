import { useCallback, useEffect, useRef, useState } from "react";
import { Renderer, RendererError, type FrameSource } from "../gl/Renderer";
import { capFactor, PIXEL_CAP, PIXEL_CAP_LOW, QualityController } from "../lib/quality";
import type { Settings } from "../lib/settings";
import type { SceneStats } from "../lib/stats";
import StatsWorker from "../workers/stats.worker.ts?worker";

export interface EngineInfo {
  fps: number;
  scale: number;
  renderWidth: number;
  renderHeight: number;
}

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (h: number) => void;
};

const STATS_INTERVAL = 333; // ms between statistics read-backs
const RVFC_WATCHDOG = 500; // ms without a frame callback before drawing every display frame instead

/**
 * Runs the render loop. A frame is uploaded and drawn only when the camera has
 * delivered a new one (requestVideoFrameCallback) or a setting changed, so a
 * 30 fps camera on a 60/120 Hz screen costs 30 uploads a second, not 60-120.
 * The preview is capped at a total pixel budget and scaled adaptively. The
 * small analysis pass runs every frame only for hypervision (its motion
 * reference); otherwise only when statistics are due, and those are read back
 * asynchronously (pixel pack buffer + fence) and handed to a worker.
 */
export function useVisionEngine(opts: {
  canvas: HTMLCanvasElement | null;
  video: HTMLVideoElement | null;
  running: boolean;
  settings: Settings;
  mirror: boolean;
  raw: boolean;
  cameraFps?: number;
}) {
  const { canvas, video, running } = opts;
  const rendererRef = useRef<Renderer | null>(null);
  const live = useRef(opts);
  live.current = opts;
  const dirty = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<EngineInfo>({ fps: 0, scale: 1, renderWidth: 0, renderHeight: 0 });
  const [stats, setStats] = useState<SceneStats | null>(null);
  const quality = useRef(new QualityController(opts.settings.lowPower));

  useEffect(() => { quality.current.setLowPower(opts.settings.lowPower); }, [opts.settings.lowPower]);
  useEffect(() => { if (opts.cameraFps) quality.current.setCameraFps(opts.cameraFps); }, [opts.cameraFps]);
  // Any change to what is shown must be drawn even if the camera has not moved on.
  useEffect(() => { dirty.current = true; }, [opts.settings, opts.mirror, opts.raw]);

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

  // Canvas size in CSS pixels, measured on resize only (not every frame).
  const cssSize = useRef({ w: 0, h: 0 });
  useEffect(() => {
    if (!canvas) return;
    const measure = () => { const r = canvas.getBoundingClientRect(); cssSize.current = { w: r.width, h: r.height }; dirty.current = true; };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  // Render loop.
  useEffect(() => {
    const r = rendererRef.current;
    if (!running || !r || !video || !canvas) return;
    const v = video as VideoWithRvfc;
    let raf = 0;
    let vfc = 0;
    let fresh = true; // a new camera frame is waiting
    let lastCallback = performance.now();
    let rvfcWorks = typeof v.requestVideoFrameCallback === "function";
    let lastInfo = 0;
    let lastStats = 0;
    let statsPending = false;
    const t0 = performance.now();
    const worker = new StatsWorker();
    worker.onmessage = (e: MessageEvent<SceneStats>) => setStats(e.data);

    const onVideoFrame = () => {
      fresh = true;
      lastCallback = performance.now();
      vfc = v.requestVideoFrameCallback!(onVideoFrame);
    };
    if (rvfcWorks) vfc = v.requestVideoFrameCallback!(onVideoFrame);

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      // Collect a finished statistics read-back without blocking.
      if (statsPending) {
        const px = r.takeAnalysis();
        if (px) { statsPending = false; worker.postMessage(px.buffer, [px.buffer]); }
      }
      // If frame callbacks stop arriving (some browsers do not fire them), draw every display frame.
      if (rvfcWorks && t - lastCallback > RVFC_WATCHDOG && video.readyState >= 2 && !video.paused) rvfcWorks = false;
      const o = live.current;
      const dynamic = o.settings.mode === "compound" && o.settings.dynamic; // animated even without new frames
      if (rvfcWorks && !fresh && !dirty.current && !dynamic) return;
      const q = quality.current;
      if (!q.shouldRender(t)) return;
      if (!r.upload(video)) return;
      const newFrame = fresh || !rvfcWorks;
      fresh = false;
      dirty.current = false;
      const scale = q.frame(t);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { w: cw, h: ch } = cssSize.current;
      const cap = capFactor(cw * dpr, ch * dpr, o.settings.lowPower ? PIXEL_CAP_LOW : PIXEL_CAP);
      const k = dpr * cap * scale;
      const w = Math.max(2, Math.round(cw * k));
      const h = Math.max(2, Math.round(ch * k));
      const statsDue = !statsPending && t - lastStats > STATS_INTERVAL;
      // Hypervision's motion reference advances only on a real new camera frame.
      const analyze = (o.settings.mode === "hyper" && newFrame) || statsDue;
      try {
        r.draw(o.settings, { width: w, height: h, pxScale: k, mirror: o.mirror, cover: true, raw: o.raw, time: (t - t0) / 1000 }, analyze);
      } catch (e) {
        // A mode's program failed to compile on this GPU: report it once and stop.
        cancelAnimationFrame(raf);
        setError(e instanceof RendererError ? e.message : "渲染失败：" + String(e));
        return;
      }
      if (statsDue && r.requestAnalysis()) { statsPending = true; lastStats = t; }
      if (t - lastInfo > 500) {
        lastInfo = t;
        setInfo((prev) => {
          const next = { fps: Math.round(q.fps), scale, renderWidth: w, renderHeight: h };
          return prev.fps === next.fps && prev.scale === next.scale && prev.renderWidth === w && prev.renderHeight === h ? prev : next;
        });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (vfc && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(vfc);
      worker.terminate();
    };
  }, [running, video, canvas]);

  /**
   * Renders a photo: from a full-resolution still when one is given (ImageCapture),
   * else from the current camera frame. Asynchronous: the GPU read-back does not
   * block the page. Longest side up to 4096 px (or what the GPU allows).
   */
  const capture = useCallback(async (settings: Settings, still?: ImageBitmap | null): Promise<{ effect: ImageData; original: HTMLCanvasElement } | null> => {
    const r = rendererRef.current;
    const v = live.current.video;
    if (!r || !v) return null;
    const src: FrameSource = still ?? v;
    if (!r.upload(src)) return null;
    const sw = still ? still.width : v.videoWidth;
    const sh = still ? still.height : v.videoHeight;
    const limit = Math.min(r.maxSize, 4096);
    const k = Math.min(1, limit / Math.max(sw, sh));
    const w = Math.round(sw * k), h = Math.round(sh * k);
    const cssW = cssSize.current.w || w;
    const mirror = live.current.mirror;
    const effect = await r.capture({ ...settings, compare: false }, {
      width: w, height: h, pxScale: Math.max(1, w / cssW), mirror, cover: false, time: performance.now() / 1000,
    });
    dirty.current = true; // the preview must be drawn again from the live camera
    const original = document.createElement("canvas");
    original.width = w;
    original.height = h;
    const ctx = original.getContext("2d")!;
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, 0, 0, w, h);
    return { effect, original };
  }, []);

  return { error, info, stats, capture };
}
