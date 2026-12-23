// Mode C — compound eye (structural simulation).
// The scene is resampled by a lattice of hexagonal ommatidia, each seeing a small
// patch of the world through its own lens. Layouts:
//   honeycomb  - regular hexagonal lattice, one sample patch per lens
//   windows    - each lens shows its own small view of the scene (multi-window)
//   radial     - lenses grow from a dense centre (fovea) outwards
// The mantis shrimp's eye is split by a "midband": six rows of specialised
// ommatidia (four colour rows with different spectral tuning, two polarization
// rows). It is drawn as a band of smaller lenses across the middle.
export const COMPOUND = /* glsl */ `
uniform float uHexDensity;  // lenses across the short side
uniform float uHexSize;     // lens fill 0.5..1
uniform int uLayout;        // 0 honeycomb, 1 windows, 2 radial
uniform float uMidband;     // 1 = draw the midband
uniform float uDynamic;     // 1 = animated ommatidia

// Hexagonal cell: xy = offset from the centre, zw = centre (unit-sized cells).
vec4 hexCell(vec2 q) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(q, r) - h;
  vec2 b = mod(q - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return vec4(gv, q - gv);
}
float hexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

// One lens: what it sees (sample centre + spread), its shape, its sheen.
vec3 lens(vec2 gv, vec2 cellCenterPx, float cellPx, float spreadPx, vec3 tint, float id) {
  float d = hexDist(gv);                       // 0 centre .. 0.5 edge
  float wob = uDynamic > 0.5 ? sin(uTime * 1.7 + id * 6.283) : 0.0;
  vec2 look = cellCenterPx + gv * spreadPx + vec2(0.0, wob * cellPx * 0.08);
  vec3 seen = cam(frameUV(look));
  float edge = 0.5 * uHexSize;
  float aa = 1.2 * uPx / cellPx;
  float inside = 1.0 - smoothstep(edge - aa, edge, d);
  float dn = d / max(edge, 1e-3);
  float dome = 1.0 - 0.55 * dn * dn;   // curved lens shading
  float sd = length(gv - vec2(-0.12, -0.14)) / 0.09;
  float spec = exp(-sd * sd) * 0.35;
  float flick = uDynamic > 0.5 ? 0.94 + 0.06 * sin(uTime * 3.1 + id * 11.0) : 1.0;
  vec3 col = seen * tint * dome * flick + spec;
  vec3 chitin = vec3(0.02, 0.035, 0.04);      // the dark wall between lenses
  return mix(chitin, col, inside);
}

vec3 compoundEye(vec2 p) {
  float shortSide = min(uRes.x, uRes.y);
  vec2 c = uRes * 0.5;
  float scan = uDynamic > 0.5 ? sin(uTime * 0.6) * shortSide * 0.01 : 0.0;   // slow eye scanning

  // Midband: six rows of smaller lenses across the centre.
  float cellPx = shortSide / max(uHexDensity, 1.0);
  float bandHalf = cellPx * 0.5 * 1.7320508 * 3.0 * 0.5;
  if (uMidband > 0.5 && uLayout != 2 && abs(p.y - c.y) < bandHalf) {
    float mCell = cellPx * 0.5;
    vec2 q = vec2(p.x, p.y - c.y + bandHalf) / mCell;
    vec4 h = hexCell(q);
    float row = clamp(floor((h.w * mCell) / (bandHalf * 2.0 / 6.0)), 0.0, 5.0);
    vec3 tints[6] = vec3[6](vec3(0.75, 0.55, 1.15), vec3(0.6, 0.85, 1.2), vec3(0.75, 1.15, 0.8),
                            vec3(1.2, 0.85, 0.55), vec3(1.0), vec3(1.0));
    vec2 centerPx = vec2(h.z * mCell, h.w * mCell + c.y - bandHalf + scan);
    vec3 col = lens(h.xy, centerPx, mCell, mCell * 0.6, tints[int(row)], hash12(h.zw));
    if (row >= 4.0) {
      // Polarization rows: brightness follows a simulated polarizer (0 deg / 90 deg).
      vec2 uv = frameUV(centerPx);
      vec2 g = sobel(uv, 1.5);
      float aop = atan(g.y, g.x) + PI * 0.5;
      float phi = row == 4.0 ? 0.0 : PI * 0.5;
      col *= 0.55 + 0.9 * 0.5 * (1.0 + cos(2.0 * (phi - aop)));
    }
    float border = smoothstep(bandHalf - 1.5 * uPx, bandHalf, abs(p.y - c.y));
    return mix(col, CYAN * 0.6, border * 0.8);
  }

  if (uLayout == 2) {
    // Radial: log-polar lattice, dense in the middle, larger lenses outwards.
    vec2 d = p - c;
    float r = max(length(d), 1.0);
    float ang = atan(d.y, d.x);
    float n = max(uHexDensity * 1.6, 12.0);           // lenses around a ring
    float k = n / (2.0 * PI);
    vec2 q = vec2(ang * k, log(r / (shortSide * 0.01)) * k);
    vec4 h = hexCell(q);
    float ca = h.z / k, cr = shortSide * 0.01 * exp(h.w / k);
    vec2 centerPx = c + cr * vec2(cos(ca), sin(ca)) + vec2(0.0, scan);
    float local = cr / k;                                // lens size in pixels here
    return lens(h.xy, centerPx, local, local * 0.7, vec3(1.0), hash12(h.zw));
  }

  vec2 q = (p - c) / cellPx;
  vec4 h = hexCell(q);
  vec2 centerPx = c + h.zw * cellPx + vec2(0.0, scan);
  if (uLayout == 1) {
    // Multi-window: every lens shows a wider, slightly shifted view of the scene.
    return lens(h.xy, centerPx, cellPx, cellPx * 5.0, vec3(1.0), hash12(h.zw));
  }
  return lens(h.xy, centerPx, cellPx, cellPx * 0.7, vec3(1.0), hash12(h.zw));
}
`;
