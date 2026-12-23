import { useCallback, useEffect, useRef, useState } from "react";

export type Facing = "environment" | "user";
export type CameraStatus = "idle" | "starting" | "live" | "paused" | "error";

export interface CameraState {
  status: CameraStatus;
  facing: Facing;
  error: string | null;
  label: string;
  width: number;
  height: number;
  /** Frame rate the camera reports (frames are drawn at this rate). */
  fps: number;
}

/** Turns a getUserMedia failure into advice a person can act on. */
export function cameraErrorMessage(e: unknown): string {
  const name = e instanceof DOMException || e instanceof Error ? e.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "没有拿到摄像头权限。请在浏览器地址栏左侧（或「设置 → 网站设置 → 相机」）允许本网站使用相机，然后点「重试」。";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "没有找到可用的摄像头。";
    case "NotReadableError":
    case "TrackStartError":
      return "摄像头正在被其他 App 使用（例如相机、视频通话），请关闭它后点「重试」。";
    case "OverconstrainedError":
      return "这台设备的摄像头不支持请求的设置，请点「重试」。";
    case "AbortError":
      return "打开摄像头被中断，请点「重试」。";
    default:
      return "打开摄像头失败：" + (e instanceof Error ? e.message : String(e));
  }
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  if (!videoRef.current && typeof document !== "undefined") {
    const v = document.createElement("video");
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.muted = true;
    v.autoplay = true;
    // In the page but invisible: some browsers only report new frames
    // (requestVideoFrameCallback) for video elements that are in the document.
    v.setAttribute("aria-hidden", "true");
    Object.assign(v.style, { position: "fixed", left: "0", top: "0", width: "2px", height: "2px", opacity: "0", pointerEvents: "none", zIndex: "-1" });
    document.body.appendChild(v);
    videoRef.current = v;
  }
  const streamRef = useRef<MediaStream | null>(null);
  const wantLive = useRef(false);
  const [state, setState] = useState<CameraState>({ status: "idle", facing: "environment", error: null, label: "", width: 0, height: 0, fps: 30 });
  const facingRef = useRef<Facing>("environment");

  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const open = useCallback(async (facing: Facing) => {
    if (!window.isSecureContext) {
      setState((s) => ({ ...s, status: "error", error: "需要通过 https:// 打开本网站才能使用摄像头。" }));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setState((s) => ({ ...s, status: "error", error: "这个浏览器不支持网页摄像头。请使用 iOS Safari 或 Android Chrome 的最新版本。" }));
      return;
    }
    setState((s) => ({ ...s, status: "starting", error: null, facing }));
    release();
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
        });
      } catch (e) {
        if (e instanceof DOMException && e.name === "OverconstrainedError") stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        else throw e;
      }
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const track = stream.getVideoTracks()[0];
      const st = track?.getSettings?.() ?? {};
      facingRef.current = facing;
      wantLive.current = true;
      setState({
        status: "live",
        facing,
        error: null,
        label: track?.label ?? "",
        width: st.width ?? v.videoWidth,
        height: st.height ?? v.videoHeight,
        fps: st.frameRate ?? 30,
      });
      track?.addEventListener("ended", () => setState((s) => (s.status === "live" ? { ...s, status: "error", error: "摄像头已断开，请点「重试」。" } : s)));
    } catch (e) {
      release();
      setState((s) => ({ ...s, status: "error", error: cameraErrorMessage(e) }));
    }
  }, [release]);

  const start = useCallback(() => open(facingRef.current), [open]);
  const flip = useCallback(() => open(facingRef.current === "user" ? "environment" : "user"), [open]);

  // Hidden page: release the camera (saves battery, frees it for other apps);
  // back on screen: take it again. Leaving the page always releases it.
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        if (streamRef.current) { release(); setState((s) => (s.status === "live" ? { ...s, status: "paused" } : s)); }
      } else if (wantLive.current && !streamRef.current) {
        void open(facingRef.current);
      }
    };
    const onHide = () => release();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      release();
    };
  }, [open, release]);

  // Keep the reported size in step with what the camera actually delivers.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onResize = () => setState((s) => ({ ...s, width: v.videoWidth || s.width, height: v.videoHeight || s.height }));
    v.addEventListener("resize", onResize);
    return () => v.removeEventListener("resize", onResize);
  }, []);

  /**
   * A full-resolution still from the sensor where the browser can take one
   * (ImageCapture: Chrome on Android); null elsewhere, then the video frame is used.
   */
  const takeStill = useCallback(async (): Promise<ImageBitmap | null> => {
    const track = streamRef.current?.getVideoTracks()[0];
    const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(): Promise<Blob> } }).ImageCapture;
    if (!track || !IC) return null;
    try {
      const blob = await Promise.race([
        new IC(track).takePhoto(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
      ]);
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }, []);

  return { video: videoRef.current, state, start, flip, takeStill };
}
