import { useCallback, useEffect, useRef, useState } from "react";
import { extensionFor, fileName, pickVideoMime } from "../lib/media";
import type { Settings } from "../lib/settings";

/** Records the processed canvas (what you see) with MediaRecorder. */
export function useRecorder(canvas: HTMLCanvasElement | null, mode: Settings["mode"]) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(0);
  const resolveStop = useRef<((f: File | null) => void) | null>(null);

  const supported = typeof window !== "undefined" && "MediaRecorder" in window && !!canvas && "captureStream" in canvas;

  const start = useCallback(() => {
    if (!canvas || !supported) { setError("这个浏览器不支持录像。"); return; }
    const mime = pickVideoMime((t) => MediaRecorder.isTypeSupported(t));
    if (!mime) { setError("这个浏览器没有可用的视频编码。"); return; }
    const stream = canvas.captureStream(30);
    const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    chunks.current = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const type = mime.split(";")[0];
      const blob = new Blob(chunks.current, { type });
      chunks.current = [];
      const file = blob.size ? new File([blob], fileName("video", mode, extensionFor(mime)), { type }) : null;
      resolveStop.current?.(file);
      resolveStop.current = null;
    };
    r.start(1000);
    rec.current = r;
    started.current = performance.now();
    setElapsed(0);
    setError(null);
    setRecording(true);
  }, [canvas, supported, mode]);

  const stop = useCallback((): Promise<File | null> => {
    const r = rec.current;
    if (!r || r.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      resolveStop.current = resolve;
      r.stop();
      rec.current = null;
      setRecording(false);
    });
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed((performance.now() - started.current) / 1000), 250);
    return () => clearInterval(id);
  }, [recording]);

  // Never leave a recorder running when the page goes away.
  useEffect(() => () => { if (rec.current && rec.current.state !== "inactive") rec.current.stop(); }, []);

  return { supported, recording, elapsed, error, start, stop };
}
