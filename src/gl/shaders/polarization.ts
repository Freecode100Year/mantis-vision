// Mode B — polarization vision, SIMULATED.
// A phone camera has no polarizing filter array, so the angle and degree of
// polarization cannot be measured. They are estimated here from the image:
//   - angle of polarization (AoP): taken perpendicular to the local luminance
//     gradient (surface edges / reflections tend to polarize along them);
//   - degree of linear polarization (DoLP): high on bright, desaturated
//     highlights (likely specular reflections) and on strong edges.
// The "filter" view then applies Malus's law, I = I0 * cos^2(phi - AoP), for a
// virtual polarizer at 0/45/90/135 degrees.
export const POLARIZATION = /* glsl */ `
uniform float uPolAngle;  // radians, virtual polarizer orientation
uniform int uPolView;     // 0 = virtual polarizer, 1 = AoP / DoLP false colour
uniform float uGlare;     // reflective-area enhancement 0..1

vec3 polarization(vec2 uv) {
  vec3 c = cam(uv);
  float L = luma(c);
  vec2 g = sobel(uv, 1.5);
  float mag = length(g);
  float aop = atan(g.y, g.x) + PI * 0.5;              // simulated angle of polarization
  float s = saturationOf(c);
  float spec = smoothstep(0.55, 0.95, L) * (1.0 - smoothstep(0.08, 0.45, s));
  float dolp = clamp(spec * (0.4 + uGlare) + smoothstep(0.04, 0.5, mag) * 0.55, 0.0, 1.0);

  if (uPolView == 1) {
    // Standard polarization-camera visualization: hue = angle, saturation = degree.
    float hue = fract(aop / PI);
    return hsv2rgb(vec3(hue, clamp(dolp * 1.4, 0.0, 1.0), 0.18 + 0.82 * L));
  }
  // Virtual polarizer: the unpolarized part passes at half strength, the polarized
  // part follows Malus's law. Normalized so the mean brightness stays the same.
  float pass = 0.5 * (1.0 + cos(2.0 * (uPolAngle - aop)));
  float I = L * ((1.0 - dolp) + dolp * 2.0 * pass);
  // Local contrast changes with the polarizer, like real polarizer photography.
  float m = localMean(uv, 12.0);
  I += (I - m) * (0.6 + 0.8 * dolp);
  // Reflective-area enhancement: highlights the polarizer lets through glow cyan,
  // blocked ones go dark and violet.
  float lit = spec * uGlare;
  vec3 base = mix(vec3(I) * vec3(0.86, 0.97, 1.0), c * (I / max(L, 0.02)), 0.35);
  base += CYAN * lit * pass * 0.7;
  base = mix(base, base * vec3(0.55, 0.45, 0.9), lit * (1.0 - pass) * 0.8);
  return base;
}
`;
