// WebGL2 renderer for the vision pipeline.
//   - one program per vision mode, compiled on first use
//   - a mip-mapped half-resolution feature texture (local mean / variance in one fetch)
//     for the modes that need it
//   - a 160x120 analysis pass (luminance, change, edges): motion reference for
//     hypervision and the source of the statistics
// Frames stay on the GPU; read-backs (statistics, photos) are asynchronous
// through pixel pack buffers and fences.
import type { Settings, VisionMode } from "../lib/settings";
import { ANALYSIS_FRAG, FEATURE_FRAG, FULLSCREEN_VERT, NEEDS_FEATURES, visionFrag } from "./shaders";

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
interface Program { prog: WebGLProgram; u: Uniforms }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

/** Anything that can be uploaded as the camera frame (video, or a full-resolution still). */
export type FrameSource = HTMLVideoElement | ImageBitmap;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private programs = new Map<VisionMode, Program>();
  private analysis: Program;
  private feature: Program;
  private vao: WebGLVertexArrayObject;
  private srcTex: WebGLTexture;
  private srcW = 0;
  private srcH = 0;
  private prev: Target;
  private cur: Target;
  private feat: Target | null = null;
  private floatFeatures: boolean;
  private shot: Target | null = null;
  private hasFrame = false;
  private lost = false;
  private statsPbo: WebGLBuffer;
  private statsFence: WebGLSync | null = null;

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
    // Variance needs more than 8 bits; render the feature texture in half float when possible.
    this.floatFeatures = !!gl.getExtension("EXT_color_buffer_float");
    this.analysis = this.program(ANALYSIS_FRAG);
    this.feature = this.program(FEATURE_FRAG);

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); // every program binds aPos to 0
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.srcTex = this.texture(false);
    this.prev = this.target(ANALYSIS_W, ANALYSIS_H);
    this.cur = this.target(ANALYSIS_W, ANALYSIS_H);
    this.statsPbo = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.statsPbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, ANALYSIS_W * ANALYSIS_H * 4, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    // Compile the default mode now; the others on first use.
    this.vision("multispectral");
  }

  get contextLost(): boolean {
    return this.lost || this.gl.isContextLost();
  }

  get maxSize(): number {
    const gl = this.gl;
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    return Math.min(vp[0], vp[1], gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
  }

  /** Uploads a camera frame (or still). Returns false until the camera delivers frames. */
  upload(src: FrameSource): boolean {
    const w = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
    const h = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
    if (src instanceof HTMLVideoElement && src.readyState < 2) return false;
    if (!w || !h) return false;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    this.srcW = w;
    this.srcH = h;
    this.hasFrame = true;
    return true;
  }

  /**
   * Draws the processed frame to the canvas (preview and video recording).
   * analyze: also run the 160x120 analysis pass (hypervision needs it each new
   * camera frame as its motion reference; otherwise only when statistics are due).
   */
  draw(s: Settings, o: FrameOptions, analyze = true): void {
    if (!this.hasFrame || this.contextLost) return;
    const gl = this.gl;
    const w = Math.max(1, Math.round(o.width));
    const h = Math.max(1, Math.round(o.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (NEEDS_FEATURES[s.mode]) this.runFeatures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    this.drawVision(s, o, w, h, false);
    if (analyze) this.runAnalysis();
  }

  /**
   * Renders the uploaded frame off-screen at w x h and reads it back without
   * stalling: the GPU writes into a pack buffer and we wait on a fence.
   * Rows come out top to bottom (flipped in the shader, not on the CPU).
   */
  async capture(s: Settings, o: FrameOptions): Promise<ImageData> {
    const gl = this.gl;
    const w = Math.round(o.width);
    const h = Math.round(o.height);
    if (!this.shot || this.shot.w !== w || this.shot.h !== h) {
      if (this.shot) { gl.deleteFramebuffer(this.shot.fb); gl.deleteTexture(this.shot.tex); }
      this.shot = this.target(w, h);
    }
    if (NEEDS_FEATURES[s.mode]) this.runFeatures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shot.fb);
    gl.viewport(0, 0, w, h);
    this.drawVision(s, o, w, h, true);
    const pbo = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    await new Promise<void>((resolve) => {
      const poll = () => {
        const st = gl.clientWaitSync(fence, 0, 0);
        if (st === gl.TIMEOUT_EXPIRED) setTimeout(poll, 4);
        else resolve();
      };
      poll();
    });
    gl.deleteSync(fence);
    const px = new Uint8ClampedArray(w * h * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(pbo);
    return new ImageData(px, w, h);
  }

  /** Starts an asynchronous copy of the latest analysis buffer. Collect it with takeAnalysis(). */
  requestAnalysis(): boolean {
    if (!this.hasFrame || this.contextLost || this.statsFence) return false;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.prev.fb); // prev holds the most recent pass
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.statsPbo);
    gl.readPixels(0, 0, ANALYSIS_W, ANALYSIS_H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.statsFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return true;
  }

  /** The analysis buffer (R luminance, G change, B edges) once the GPU is done, else null. */
  takeAnalysis(): Uint8Array | null {
    if (!this.statsFence || this.contextLost) return null;
    const gl = this.gl;
    const st = gl.clientWaitSync(this.statsFence, 0, 0);
    if (st === gl.TIMEOUT_EXPIRED) return null;
    gl.deleteSync(this.statsFence);
    this.statsFence = null;
    if (st === gl.WAIT_FAILED) return null;
    const px = new Uint8Array(ANALYSIS_W * ANALYSIS_H * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.statsPbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return px;
  }

  /** Compiles a mode ahead of time (e.g. right after the user picks it). */
  warm(mode: VisionMode): void {
    this.vision(mode);
  }

  dispose(): void {
    const gl = this.gl;
    for (const t of [this.prev, this.cur, this.feat, this.shot]) if (t) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    if (this.statsFence) gl.deleteSync(this.statsFence);
    gl.deleteBuffer(this.statsPbo);
    gl.deleteTexture(this.srcTex);
    for (const p of [...this.programs.values(), this.analysis, this.feature]) gl.deleteProgram(p.prog);
    gl.deleteVertexArray(this.vao);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  // ------------------------------------------------------------------ internals

  private vision(mode: VisionMode): Program {
    let p = this.programs.get(mode);
    if (!p) { p = this.program(visionFrag(mode)); this.programs.set(mode, p); }
    return p;
  }

  private drawVision(s: Settings, o: FrameOptions, w: number, h: number, flipY: boolean): void {
    const gl = this.gl;
    const { prog, u } = this.vision(s.mode);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.prev.tex);
    gl.uniform1i(u.uVideo, 0);
    gl.uniform1i(u.uPrev, 1);
    if (this.feat && NEEDS_FEATURES[s.mode]) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.feat.tex);
      gl.uniform1i(u.uFeat, 2);
      gl.uniform1f(u.uFeatScale, this.srcW / this.feat.w);
    }
    gl.uniform2f(u.uRes, o.width, o.height);
    gl.uniform2f(u.uView, w, h);
    gl.uniform2f(u.uOrigin, 0, 0);
    gl.uniform2f(u.uVideoSize, this.srcW, this.srcH);
    gl.uniform1f(u.uMirror, o.mirror ? 1 : 0);
    gl.uniform1f(u.uFit, o.cover ? 1 : 0);
    gl.uniform1f(u.uTime, o.time);
    gl.uniform1f(u.uPx, o.pxScale);
    gl.uniform1f(u.uFlipY, flipY ? 1 : 0);
    gl.uniform1f(u.uIntensity, s.intensity);
    gl.uniform1f(u.uCompare, s.compare ? 1 : 0);
    gl.uniform1f(u.uSplit, s.split);
    gl.uniform1f(u.uRaw, o.raw ? 1 : 0);
    gl.uniform3f(u.uGain, s.gainR, s.gainG, s.gainB);
    gl.uniform1f(u.uBrightness, s.brightness);
    gl.uniform1f(u.uContrast, s.contrast);
    gl.uniform1f(u.uSaturation, s.saturation);
    // Mode uniforms (absent ones resolve to null and are ignored).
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

  /** Half-resolution luminance and luminance², then mip-mapped. */
  private runFeatures(): void {
    const gl = this.gl;
    const fw = Math.max(1, Math.round(this.srcW / 2));
    const fh = Math.max(1, Math.round(this.srcH / 2));
    if (!this.feat || this.feat.w !== fw || this.feat.h !== fh) {
      if (this.feat) { gl.deleteFramebuffer(this.feat.fb); gl.deleteTexture(this.feat.tex); }
      this.feat = this.target(fw, fh, true);
    }
    const { prog, u } = this.feature;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.feat.fb);
    gl.viewport(0, 0, fw, fh);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.uniform1i(u.uVideo, 0);
    gl.uniform2f(u.uVideoSize, this.srcW, this.srcH);
    gl.uniform2f(u.uOut, fw, fh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, this.feat.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Analysis pass into `cur` (reading `prev`), then swap: `prev` = this frame. */
  private runAnalysis(): void {
    const gl = this.gl;
    const { prog, u } = this.analysis;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cur.fb);
    gl.viewport(0, 0, ANALYSIS_W, ANALYSIS_H);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.prev.tex);
    gl.uniform1i(u.uVideo, 0);
    gl.uniform1i(u.uPrev, 1);
    gl.uniform2f(u.uVideoSize, this.srcW, this.srcH);
    gl.uniform2f(u.uOut, ANALYSIS_W, ANALYSIS_H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    [this.prev, this.cur] = [this.cur, this.prev];
  }

  private program(fs: string): Program {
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
    const prog = gl.createProgram()!;
    const v = compile(gl.VERTEX_SHADER, FULLSCREEN_VERT);
    const f = compile(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new RendererError("着色器链接失败：" + gl.getProgramInfoLog(prog));
    const out: Uniforms = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) out[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u: new Proxy(out, { get: (o, k: string) => o[k] ?? null }) };
  }

  private texture(mipmaps: boolean): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  private target(w: number, h: number, features = false): Target {
    const gl = this.gl;
    const tex = this.texture(features);
    if (features && this.floatFeatures) {
      const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
    } else if (features) {
      const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (features && this.floatFeatures) {
        // Half float not renderable after all: fall back to 8 bits.
        gl.deleteFramebuffer(fb);
        gl.deleteTexture(tex);
        this.floatFeatures = false;
        return this.target(w, h, true);
      }
      throw new RendererError(`无法创建 ${w}×${h} 的渲染缓冲`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }
}
