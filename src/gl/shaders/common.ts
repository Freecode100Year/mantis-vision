// Shared GLSL (WebGL2 / GLSL ES 3.00) used by every vision mode.
// Coordinates: p is the output pixel, measured from the top-left of the full frame.

export const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
`;

export const UNIFORMS = /* glsl */ `
uniform sampler2D uVideo;   // camera frame, row 0 = top
uniform sampler2D uPrev;    // previous frame luminance (R), low resolution
uniform vec2 uRes;          // full output frame in pixels
uniform vec2 uView;         // part of the frame being drawn
uniform vec2 uOrigin;       // its top-left in the full frame
uniform vec2 uVideoSize;    // camera frame in pixels
uniform float uMirror;      // 1 = front camera (mirror)
uniform float uFit;         // 1 = cover the frame, 0 = show the whole camera frame
uniform float uTime;        // seconds
uniform float uPx;          // device pixels per CSS pixel
uniform float uFlipY;       // 1 = rows bottom-up in memory read top-down (photo read-back without a CPU flip)
`;

// Mip-mapped feature texture (half camera resolution): R = mean luminance,
// G = mean of luminance squared. Its mip levels give local means and local
// variance over any neighbourhood with one texture fetch instead of many taps.
export const FEATURES = /* glsl */ `
uniform sampler2D uFeat;
uniform float uFeatScale;   // camera texels per feature texel (level 0)
// Mean luminance over a box about 'size' camera texels wide.
float localMean(vec2 uv, float size) {
  return textureLod(uFeat, uv, log2(max(size / uFeatScale, 1.0))).r;
}
// (mean, mean of squares) over a box about 'size' camera texels wide.
vec2 localMoments(vec2 uv, float size) {
  return textureLod(uFeat, uv, log2(max(size / uFeatScale, 1.0))).rg;
}
`;

export const COMMON = /* glsl */ `
const float PI = 3.14159265359;
const vec3 CYAN = vec3(0.18, 0.92, 0.84);
const vec3 VIOLET = vec3(0.62, 0.38, 1.0);
const vec3 ORANGE = vec3(1.0, 0.58, 0.18);

// Output pixel -> camera texture coordinate. With uFit = 1 the camera covers the
// frame (cropping the overflow); outside the camera frame uv leaves 0..1.
vec2 frameUV(vec2 p) {
  vec2 c = uRes * 0.5;
  float s = uFit > 0.5 ? max(uRes.x / uVideoSize.x, uRes.y / uVideoSize.y)
                       : min(uRes.x / uVideoSize.x, uRes.y / uVideoSize.y);
  vec2 uv = (p - c) / (uVideoSize * s) + 0.5;
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  return uv;
}
vec3 cam(vec2 uv) { return texture(uVideo, clamp(uv, 0.0, 1.0)).rgb; }
vec2 texel() { return 1.0 / uVideoSize; }

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float camL(vec2 uv) { return luma(cam(uv)); }

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
float saturationOf(vec3 c) { float mx = max(c.r, max(c.g, c.b)); return mx <= 0.0 ? 0.0 : (mx - min(c.r, min(c.g, c.b))) / mx; }

// Sobel gradient of luminance, step = texels between taps.
vec2 sobel(vec2 uv, float step_) {
  vec2 t = texel() * step_;
  float tl = camL(uv + t * vec2(-1, -1)), tc = camL(uv + t * vec2(0, -1)), tr = camL(uv + t * vec2(1, -1));
  float ml = camL(uv + t * vec2(-1, 0)),                                  mr = camL(uv + t * vec2(1, 0));
  float bl = camL(uv + t * vec2(-1, 1)), bc = camL(uv + t * vec2(0, 1)), br = camL(uv + t * vec2(1, 1));
  return vec2((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl), (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr));
}


float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

// Brightness, contrast, saturation and channel gains, applied after every mode.
export const ADJUST = /* glsl */ `
uniform vec3 uGain;
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
vec3 adjust(vec3 c) {
  c *= uGain;
  c += uBrightness;
  c = (c - 0.5) * uContrast + 0.5;
  float l = luma(c);
  c = mix(vec3(l), c, uSaturation);
  return clamp(c, 0.0, 1.0);
}
`;
