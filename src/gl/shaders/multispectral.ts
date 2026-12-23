// Mode A — multispectral vision, SIMULATED.
// A phone camera records only three broad bands (R, G, B) behind an IR-cut filter.
// Everything here is an estimate from those three numbers ("pseudo-bands"),
// used to separate materials by colour; nothing is a real UV or IR measurement.
export const MULTISPECTRAL = /* glsl */ `
uniform int uSpectral; // 0 = IR style, 1 = UV style, 2 = false-colour multispectral

// Pseudo near-infrared: red-weighted, with a strong lift for vegetation (green
// excess), mimicking how leaves glow in real NIR photographs.
float pseudoNIR(vec3 c) {
  float exg = clamp((2.0 * c.g - c.r - c.b) * 1.6, 0.0, 1.0);
  return clamp(0.62 * c.r + 0.18 * c.g + 0.85 * exg, 0.0, 1.0);
}
// Pseudo ultraviolet: short-wave emphasis; bright, low-saturation surfaces (sky,
// glare) lift, warm saturated colours fall, as in real UV photographs.
float pseudoUV(vec3 c) {
  float s = saturationOf(c);
  return clamp(1.15 * c.b - 0.45 * c.r + 0.25 * c.g + 0.3 * (1.0 - s) * luma(c), 0.0, 1.0);
}

vec3 multispectral(vec2 uv) {
  vec3 c = cam(uv);
  float L = luma(c);
  float nir = pseudoNIR(c);
  float uvb = pseudoUV(c);
  if (uSpectral == 0) {
    // False-colour infrared (Aerochrome-like): NIR -> red, red -> green, green -> blue.
    vec3 ir = vec3(nir, c.r, c.g);
    return mix(ir, ir * 1.1 + vec3(0.02, 0.0, 0.03), 0.5);
  }
  if (uSpectral == 1) {
    // Violet monochrome of the pseudo-UV band, with a hot core for the brightest returns.
    float t = smoothstep(0.02, 0.9, uvb);
    vec3 col = mix(vec3(0.03, 0.0, 0.09), vec3(0.58, 0.42, 1.0), t);
    float t2 = t * t;
    return col + vec3(0.85, 0.92, 1.0) * (t2 * t2) * 0.6;
  }
  // Five pseudo-bands (UV, B, G, R, NIR) projected onto three display axes that
  // separate materials: NIR excess (foliage, skin) -> orange, short-wave excess
  // (sky, plastics, glare) -> violet, visible hue difference -> cyan.
  float a = smoothstep(0.02, 0.45, nir - L * 0.75);
  float b = smoothstep(0.02, 0.40, uvb - L * 0.65);
  float d = smoothstep(0.03, 0.35, abs(c.r - c.g) + abs(c.g - c.b) - a * 0.3);
  vec3 col = vec3(L * 0.42);
  col += ORANGE * a * 0.95;
  col += VIOLET * b * 0.9;
  col += CYAN * d * 0.55 * (1.0 - a) * (1.0 - b * 0.5);
  return col;
}
`;
