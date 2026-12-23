// Mode D — hypervision: computational enhancement fused into one false-colour image.
//   edges   - Sobel magnitude, coloured by direction
//   texture - local luminance variance (fine structure)
//   motion  - difference to the previous frame (kept on the GPU, low resolution)
//   HDR     - local tone mapping: each pixel against its neighbourhood mean
// Local means, variance and the motion comparison come from the mip-mapped
// feature texture (one fetch each); only the Sobel edges sample at full resolution.
export const HYPERVISION = /* glsl */ `
uniform float uEdges;
uniform float uTexture;
uniform float uMotion;
uniform float uHdr;

vec3 hypervision(vec2 uv) {
  vec3 c = cam(uv);
  float L = luma(c);

  // HDR-style local tone mapping.
  float m1 = localMean(uv, 12.0), m2 = localMean(uv, 44.0);
  float m = mix(m1, m2, 0.5);
  float local = L / (m + 0.12) * (m + 0.12 * 0.5);     // pull each pixel towards mid-grey by its surroundings
  float detail = (L - m1) * 2.2;
  float tone = clamp(mix(L, 0.45 + (local - 0.45) * 0.85 + detail, uHdr), 0.0, 1.0);
  vec3 base = c * (tone / max(L, 0.03));
  base = mix(vec3(tone), base, 0.55) * 0.82;

  // Edges by direction.
  vec2 g = sobel(uv, 1.0);
  float mag = length(g);
  float e = smoothstep(0.025, 0.22, mag) * uEdges;
  vec3 edgeCol = mix(CYAN, hsv2rgb(vec3(fract(atan(g.y, g.x) / (2.0 * PI)), 0.6, 1.0)), 0.4) * 1.15;

  // Texture: local luminance variance over about six camera texels.
  vec2 mom = localMoments(uv, 6.0);
  float var = max(mom.y - mom.x * mom.x, 0.0);
  float tx = smoothstep(0.0004, 0.006, var) * (1.0 - e) * uTexture;

  // Motion against the previous frame, both blurred to the analysis resolution.
  float now = localMean(uv, uVideoSize.x / 160.0);
  float before = texture(uPrev, clamp(uv, 0.0, 1.0)).r;
  float mo = smoothstep(0.035, 0.16, abs(now - before)) * uMotion;

  vec3 col = base;
  col = mix(col, VIOLET * (0.45 + 1.1 * L), tx * 0.7);
  col = mix(col, edgeCol, e);
  col = mix(col, ORANGE * (0.7 + 0.5 * L), mo * 0.85);
  return col;
}
`;
