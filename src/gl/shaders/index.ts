// Assembles the GLSL modules into the two programs the renderer uses.
import { ADJUST, COMMON, HEADER, UNIFORMS } from "./common";
import { COMPOUND } from "./compoundEye";
import { HYPERVISION } from "./hypervision";
import { MULTISPECTRAL } from "./multispectral";
import { POLARIZATION } from "./polarization";

export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** The vision pipeline: one mode, then intensity, adjustments and the compare split. */
export const VISION_FRAG =
  HEADER +
  UNIFORMS +
  COMMON +
  ADJUST +
  MULTISPECTRAL +
  POLARIZATION +
  COMPOUND +
  HYPERVISION +
  /* glsl */ `
uniform int uMode;          // 0 multispectral, 1 polarization, 2 compound eye, 3 hypervision
uniform float uIntensity;   // effect strength 0..1
uniform float uCompare;     // 1 = split view (original | processed)
uniform float uSplit;       // divider position 0..1
uniform float uRaw;         // 1 = original only (hold-to-compare)
out vec4 outColor;

void main() {
  vec2 p = uOrigin + vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 uv = frameUV(p);
  vec3 original = cam(uv);
  bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));

  vec3 fx;
  if (uMode == 0) fx = multispectral(uv);
  else if (uMode == 1) fx = polarization(uv);
  else if (uMode == 2) fx = compoundEye(p);
  else fx = hypervision(uv);

  vec3 col = adjust(mix(original, fx, uIntensity));
  if (uRaw > 0.5 || (uCompare > 0.5 && p.x < uSplit * uRes.x)) col = original;
  if (uCompare > 0.5 && uRaw < 0.5) {
    float d = abs(p.x - uSplit * uRes.x);
    col = mix(col, CYAN, 1.0 - smoothstep(0.6 * uPx, 1.6 * uPx, d));
  }
  if (outside && uMode != 2) col = vec3(0.0);
  outColor = vec4(col, 1.0);
}
`;

/**
 * Low-resolution analysis pass over the whole camera frame (not the screen):
 *   R = luminance (blurred a little), G = change since the previous frame,
 *   B = edge magnitude. Feeds motion detection (as uPrev next frame) and the
 *   statistics worker, so full frames never travel back to the CPU.
 */
export const ANALYSIS_FRAG =
  HEADER +
  UNIFORMS +
  COMMON +
  /* glsl */ `
uniform vec2 uOut;  // size of this pass in pixels
out vec4 outColor;
void main() {
  // Stored so that texture row t.y holds camera row uv.y: later passes sample it with the camera uv.
  vec2 uv = gl_FragCoord.xy / uOut;
  vec2 t = 1.0 / uOut * 0.25;
  float l = (camL(uv + t * vec2(-1, -1)) + camL(uv + t * vec2(1, -1)) + camL(uv + t * vec2(-1, 1)) + camL(uv + t * vec2(1, 1))) * 0.25;
  float prev = texture(uPrev, uv).r;
  float edge = clamp(length(sobel(uv, uVideoSize.x / uOut.x)) * 1.5, 0.0, 1.0);
  outColor = vec4(l, clamp(abs(l - prev) * 4.0, 0.0, 1.0), edge, 1.0);
}
`;
