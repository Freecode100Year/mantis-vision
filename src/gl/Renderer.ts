// WebGL2 renderer for the vision pipeline. Frames stay on the GPU; the only
// read-backs are a tiny analysis buffer (for statistics, a few times a second)
// and the full image when a photo is taken.
import type { Settings, VisionMode } from "../lib/settings";
import { ANALYSIS_FRAG, FULLSCREEN_VERT, VISION_FRAG } from "./shaders";

const MODE_INDEX: Record<VisionMode, number> = { multispectral: 0, polarization: 1, compound: 2, hyper: 3 };
const SPECTRAL_INDEX = { ir: 0, uv: 1, false: 2 } as const;
const LAYOUT_INDEX = { honeycomb: 0, windows: 1, radial: 2 } as const;

export const ANALYSIS_W = 160;
export const ANALYSIS_H = 120;

export interface FrameOptions {
  /** Full frame size in device pixels. */
  width: number;
  height: number;
  /** Device pixels per CSS pixel (keeps lines crisp at any resolution). */
  pxScale: number;
  mirror: boolean;
  /** true: cover the frame (preview); false: show the whole camera frame (photos). */
  cover: boolean;
  raw?: boolean;
  time: number;
}

export class RendererError extends Error {}

type Uniforms = Record<string, WebGLUniformLocation | null>;

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private vision: WebGLProgram;
  private analysis: WebGLProgram;
  private vu: Uniforms;
  private au: Uniforms;
  private vao: WebGLVertexArrayObject;
  private videoTex: WebGLTexture;
  private prev: Target;
  private cur: Target;
  private hasFrame = false;
  private lost = false;
  // Asynchronous read-back of the analysis buffer (pixel pack buffer + fence),
  // so reading statistics never stalls the GPU pipeline.
  private pbo: WebGLBuffer;
  private fence: WebGLSync | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
      desynchronized: true,
    });
    if (!gl) throw new RendererError("这个浏览器不支持 WebGL2，无法在显卡上实时处理画面。请更新系统或换用最新版 Chrome / Safari。");
    this.gl = gl;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    this.vision = this.program(FULLSCREEN_VERT, VISION_FRAG);
    this.analysis = this.program(FULLSCREEN_VERT, ANALYSIS_FRAG);
    this.vu = this.locations(this.vision);
    this.au = this.locations(this.analysis);

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    for (const prog of [this.vision, this.analysis]) {
      const loc = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    this.videoTex = this.texture();
    this.prev = this.target(ANALYSIS_W, ANALYSIS_H);
    this.cur = this.target(ANALYSIS_W, ANALYSIS_H);
    this.pbo = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, ANALYSIS_W * ANALYSIS_H * 4, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  get contextLost(): boolean {
    return this.lost || this.gl.isContextLost();
  }

  get maxSize(): number {
    const gl = this.gl;
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    return Math.min(vp[0], vp[1], gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
  }

  /** Uploads the current camera frame. Returns false until the camera delivers frames. */
  upload(video: HTMLVideoElement): boolean {
    if (video.readyState < 2 || !video.videoWidth) return false;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    this.hasFrame = true;
    return true;
  }

  /**
   * Draws the processed frame to the canvas (preview and video recording).
   * analyze: also run the low-resolution analysis pass. Hypervision needs it every
   * frame (it is the motion reference); otherwise only when statistics are due.
   */
  draw(video: HTMLVideoElement, s: Settings, o: FrameOptions, analyze = true): void {
    if (!this.hasFrame || this.contextLost) return;
    const gl = this.gl;
    const w = Math.max(1, Math.round(o.width));
    const h = Math.max(1, Math.round(o.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    this.drawVision(video, s, o, { x: 0, y: 0, w, h });
    if (analyze) this.runAnalysis(video);
  }

  /**
   * Renders one frame off-screen at full size and reads it back (photos).
   * Returns RGBA rows top to bottom.
   */
  capture(video: HTMLVideoElement, s: Settings, o: FrameOptions): ImageData {
    const gl = this.gl;
    const w = Math.round(o.width);
    const h = Math.round(o.height);
    const t = this.target(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, w, h);
    this.drawVision(video, s, o, { x: 0, y: 0, w, h });
    const pixels = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(t.fb);
    gl.deleteTexture(t.tex);
    // GL rows run bottom-up; images run top-down.
    const out = new Uint8ClampedArray(w * h * 4);
    const row = w * 4;
    for (let y = 0; y < h; y++) out.set(pixels.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    return new ImageData(out, w, h);
  }

  /**
   * Starts copying the latest analysis buffer (R luminance, G change, B edges,
   * ANALYSIS_W x ANALYSIS_H) into a pack buffer without waiting for the GPU.
   * Collect it with takeAnalysis() on a later frame.
   */
  requestAnalysis(): boolean {
    if (!this.hasFrame || this.contextLost || this.fence) return false;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.prev.fb); // prev holds the most recent pass
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.readPixels(0, 0, ANALYSIS_W, ANALYSIS_H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return true;
  }

  /** The requested analysis buffer once the GPU has finished it, else null (try again next frame). */
  takeAnalysis(): Uint8Array | null {
    if (!this.fence || this.contextLost) return null;
    const gl = this.gl;
    const st = gl.clientWaitSync(this.fence, 0, 0);
    if (st === gl.TIMEOUT_EXPIRED) return null;
    gl.deleteSync(this.fence);
    this.fence = null;
    if (st === gl.WAIT_FAILED) return null;
    const px = new Uint8Array(ANALYSIS_W * ANALYSIS_H * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return px;
  }

  dispose(): void {
    const gl = this.gl;
    for (const t of [this.prev, this.cur]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    if (this.fence) gl.deleteSync(this.fence);
    gl.deleteBuffer(this.pbo);
    gl.deleteTexture(this.videoTex);
    gl.deleteProgram(this.vision);
    gl.deleteProgram(this.analysis);
    gl.deleteVertexArray(this.vao);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  // ------------------------------------------------------------------ internals

  private drawVision(video: HTMLVideoElement, s: Settings, o: FrameOptions, view: { x: number; y: number; w: number; h: number }): void {
    const gl = this.gl;
    const u = this.vu;
    gl.useProgram(this.vision);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.prev.tex);
    gl.uniform1i(u.uVideo, 0);
    gl.uniform1i(u.uPrev, 1);
    gl.uniform2f(u.uRes, o.width, o.height);
    gl.uniform2f(u.uView, view.w, view.h);
    gl.uniform2f(u.uOrigin, view.x, view.y);
    gl.uniform2f(u.uVideoSize, video.videoWidth, video.videoHeight);
    gl.uniform1f(u.uMirror, o.mirror ? 1 : 0);
    gl.uniform1f(u.uFit, o.cover ? 1 : 0);
    gl.uniform1f(u.uTime, o.time);
    gl.uniform1f(u.uPx, o.pxScale);
    gl.uniform1i(u.uMode, MODE_INDEX[s.mode]);
    gl.uniform1f(u.uIntensity, s.intensity);
    gl.uniform1f(u.uCompare, s.compare ? 1 : 0);
    gl.uniform1f(u.uSplit, s.split);
    gl.uniform1f(u.uRaw, o.raw ? 1 : 0);
    gl.uniform3f(u.uGain, s.gainR, s.gainG, s.gainB);
    gl.uniform1f(u.uBrightness, s.brightness);
    gl.uniform1f(u.uContrast, s.contrast);
    gl.uniform1f(u.uSaturation, s.saturation);
    gl.uniform1i(u.uSpectral, SPECTRAL_INDEX[s.spectral]);
    gl.uniform1f(u.uPolAngle, (s.polarAngle * Math.PI) / 180);
    gl.uniform1i(u.uPolView, s.polarView === "aop" ? 1 : 0);
    gl.uniform1f(u.uGlare, s.glare);
    gl.uniform1f(u.uHexDensity, s.hexDensity);
    gl.uniform1f(u.uHexSize, s.hexSize);
    gl.uniform1i(u.uLayout, LAYOUT_INDEX[s.layout]);
    gl.uniform1f(u.uMidband, s.midband ? 1 : 0);
    gl.uniform1f(u.uDynamic, s.dynamic ? 1 : 0);
    gl.uniform1f(u.uEdges, s.edges);
    gl.uniform1f(u.uTexture, s.texture);
    gl.uniform1f(u.uMotion, s.motion);
    gl.uniform1f(u.uHdr, s.hdr);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Analysis pass into `cur` (reading `prev`), then swap: `prev` = this frame. */
  private runAnalysis(video: HTMLVideoElement): void {
    const gl = this.gl;
    const u = this.au;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cur.fb);
    gl.viewport(0, 0, ANALYSIS_W, ANALYSIS_H);
    gl.useProgram(this.analysis);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.prev.tex);
    gl.uniform1i(u.uVideo, 0);
    gl.uniform1i(u.uPrev, 1);
    gl.uniform2f(u.uVideoSize, video.videoWidth, video.videoHeight);
    gl.uniform2f(u.uOut, ANALYSIS_W, ANALYSIS_H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    [this.prev, this.cur] = [this.cur, this.prev];
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new RendererError("着色器编译失败：" + log);
      }
      return sh;
    };
    const p = gl.createProgram()!;
    const v = compile(gl.VERTEX_SHADER, vs);
    const f = compile(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new RendererError("着色器链接失败：" + gl.getProgramInfoLog(p));
    return p;
  }

  private locations(p: WebGLProgram): Uniforms {
    const gl = this.gl;
    const out: Uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      if (info) out[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name);
    }
    return new Proxy(out, { get: (o, k: string) => o[k] ?? null });
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      throw new RendererError(`无法创建 ${w}×${h} 的渲染缓冲`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex };
  }
}
