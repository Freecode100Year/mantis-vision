// Assembles the GLSL modules into programs. Each vision mode is its own
// program, holding only the code that mode runs: fewer registers per pixel
// than one program with every mode behind branches, and a mode is compiled
// the first time it is used.
import type { VisionMode } from "../../lib/settings";
import { ADJUST, COMMON, FEATURES, HEADER, UNIFORMS } from "./common";
import { COMPOUND } from "./compoundEye";
import { HYPERVISION } from "./hypervision";
import { MULTISPECTRAL } from "./multispectral";
import { POLARIZATION } from "./polarization";

export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** Modes that read the mip-mapped feature texture (rendered each frame only for them). */
export const NEEDS_FEATURES: Record<VisionMode, boolean> = { multispectral: false, polarization: true, compound: false, hyper: true };

const MODULE: Record<VisionMode, { src: string; call: string }> = {
  multispectral: { src: MULTISPECTRAL, call: "multispectral(uv)" },
  polarization: { src: POLARIZATION, call: "polarization(uv)" },
  compound: { src: COMPOUND, call: "compoundEye(p)" },
  hyper: { src: HYPERVISION, call: "hypervision(uv)" },
};

/** The vision pipeline for one mode: the effect, then intensity, adjustments and the compare split. */
export function visionFrag(mode: VisionMode): string {
  const m = MODULE[mode];
  return (
    HEADER +
    UNIFORMS +
    COMMON +
    (NEEDS_FEATURES[mode] ? FEATURES : "") +
    ADJUST +
    m.src +
    /* glsl */ `
uniform float uIntensity;   // effect strength 0..1
uniform float uCompare;     // 1 = split view (original | processed)
uniform float uSplit;       // divider position 0..1
uniform float uRaw;         // 1 = original only (hold-to-compare)
out vec4 outColor;

void main() {
  float fy = uFlipY > 0.5 ? gl_FragCoord.y : uView.y - gl_FragCoord.y;
  vec2 p = uOrigin + vec2(gl_FragCoord.x, fy);
  vec2 uv = frameUV(p);
  vec3 original = cam(uv);
  bool outside = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));

  vec3 fx = ${m.call};

  vec3 col = adjust(mix(original, fx, uIntensity));
  if (uRaw > 0.5 || (uCompare > 0.5 && p.x < uSplit * uRes.x)) col = original;
  if (uCompare > 0.5 && uRaw < 0.5) {
    float d = abs(p.x - uSplit * uRes.x);
    col = mix(col, CYAN, 1.0 - smoothstep(0.6 * uPx, 1.6 * uPx, d));
  }
  ${mode === "compound" ? "" : "if (outside) col = vec3(0.0);"}
  outColor = vec4(col, 1.0);
}
`
  );
}

/**
 * Feature pass at half camera resolution: R = mean luminance of a 2x2 block of
 * camera texels, G = mean of their squares. Mip-mapped afterwards, so local
 * means and variances at any scale cost one fetch.
 */
export const FEATURE_FRAG =
  HEADER +
  UNIFORMS +
  COMMON +
  /* glsl */ `
uniform vec2 uOut;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uOut;    // row t.y holds camera row uv.y
  vec2 t = texel() * 0.5;
  float a = camL(uv + t * vec2(-1, -1)), b = camL(uv + t * vec2(1, -1));
  float c = camL(uv + t * vec2(-1, 1)), d = camL(uv + t * vec2(1, 1));
  outColor = vec4((a + b + c + d) * 0.25, (a * a + b * b + c * c + d * d) * 0.25, 0.0, 1.0);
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
