// The shaders. BACKDROP and FACADE are drawn once into textures, because nothing in them moves. LOOK draws
// every quad on the street, and uKind says what the quad is.
const COMMON = `
const float PI = 3.14159265;
// Whole-number hash: fract() of big numbers rounds differently on some phone GPUs and puts edges in noise.
float hash(vec2 p) { highp uvec2 q = floatBitsToUint(p + 8192.0); q = (q ^ (q >> 11u)) * uvec2(1597334673u, 3812015801u); highp uint h = q.x ^ (q.y + (q.x >> 7u)); h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return float(h >> 8u) / 16777216.0; }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float box(vec2 p, vec4 r, float k) { vec2 c = r.xy + r.zw * 0.5, d = abs(p - c) - r.zw * 0.5 + k; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - k; }
`;

// #region backdrop
export const BACKDROP = COMMON + `
uniform float uWhich; const vec2 S = vec2(290.0, 300.0);
vec3 pond(vec2 p) {
  float y = p.y / 205.0; vec3 c = mix(vec3(0.07, 0.11, 0.27), vec3(0.42, 0.33, 0.52), smoothstep(0.0, 0.6, y)); c = mix(c, vec3(1.0, 0.66, 0.44), smoothstep(0.5, 1.0, y));
  vec2 cell = floor(p / 9.0), o = vec2(hash(cell), hash(cell + 40.0)) * 7.0 + 1.0; c += step(0.72, hash(cell + 9.0)) * smoothstep(1.3, 0.2, length(p - cell * 9.0 - o)) * (1.0 - y);
  float m = length(p - vec2(206.0, 88.0)); c += vec3(1.0, 0.9, 0.7) * 0.22 * exp(-max(m - 19.0, 0.0) / 24.0); if (m < 19.0) c = vec3(1.0, 0.95, 0.82) * (0.9 + 0.1 * noise(p * 0.2));
  for (int i = 0; i < 3; i++) {
    float k = float(i), h = 150.0 + k * 22.0 + sin(p.x * (0.018 + k * 0.007) + k * 2.4) * (17.0 - k * 4.0) + noise(vec2(p.x * 0.07, k * 9.0)) * 7.0;
    if (p.y > h) c = mix(mix(vec3(0.46, 0.45, 0.68), vec3(0.62, 0.66, 0.84), k * 0.5), vec3(0.85, 0.88, 0.97), smoothstep(26.0, 0.0, p.y - h) * 0.6) * (0.94 + 0.06 * noise(p * 0.3));
    if (i == 1) for (int j = 0; j < 6; j++) {                                          // the village on the second hill
      float x = 18.0 + float(j) * 49.0 + hash(vec2(j, 3)) * 14.0, w = 11.0 + hash(vec2(j, 5)) * 5.0, g = 186.0 + sin(x * 0.03) * 6.0, top = g - 15.0 - hash(vec2(j, 8)) * 8.0; if (j == 3) { w = 7.0; top = g - 38.0; }
      float roof = top - (w + 3.0 - abs(p.x - x)) * (j == 3 ? 2.6 : 0.8);
      if (abs(p.x - x) < w && p.y > top && p.y < g) { c = vec3(0.27, 0.22, 0.34); vec2 q = abs(vec2(mod(p.x - x + w, w) - w * 0.5, mod(p.y - top, 11.0) - 6.0)); if (max(q.x - 2.2, q.y - 2.8) < 0.0) c = vec3(1.0, 0.8, 0.4); }
      if (abs(p.x - x) < w + 3.0 && p.y > roof && p.y <= top) c = vec3(0.9, 0.92, 1.0);
    }
  }
  return c;
}
vec3 parlour(vec2 p) {
  vec3 c = mix(vec3(0.13, 0.30, 0.25), vec3(0.17, 0.37, 0.30), step(0.5, fract(p.x / 29.0))); vec2 q = vec2(p.x + 14.5 * step(0.5, fract(p.y / 58.0)), p.y); q = vec2(mod(q.x, 29.0) - 14.5, mod(p.y, 29.0) - 14.5);
  float a = atan(q.y, q.x), d = length(q) - 7.0 - 3.0 * cos(a * 4.0); c = mix(c, vec3(0.72, 0.58, 0.28), smoothstep(1.0, 0.0, abs(d)) * 0.8); c = mix(c, vec3(0.72, 0.58, 0.28), smoothstep(2.6, 1.8, length(q)) * 0.8);
  if (p.y > 196.0) { c = vec3(0.36, 0.21, 0.13) * (0.85 + 0.2 * noise(p * vec2(0.03, 0.5))); float b = box(vec2(mod(p.x, 58.0), p.y), vec4(8, 210, 42, 60), 2.0); c *= 1.0 + 0.4 * smoothstep(1.6, 0.0, abs(b)) - 0.14 * step(b, 0.0); }
  c = mix(c, vec3(0.62, 0.42, 0.22), smoothstep(3.0, 2.0, abs(p.y - 196.0)));
  // Two pictures on the wall.
  for (int i = 0; i < 2; i++) { vec4 r = i == 0 ? vec4(26, 72, 58, 74) : vec4(206, 72, 58, 74); float e = box(p, r, 2.0); if (e < 6.0) { c = vec3(0.80, 0.62, 0.26) * (0.75 + 0.3 * smoothstep(0.0, 6.0, abs(e - 3.0) * 2.0)); if (e < 0.0) { vec2 u = (p - r.xy) / r.zw; c = mix(vec3(0.62, 0.75, 0.86), vec3(0.95, 0.88, 0.75), u.y); if (u.y > 0.62 + 0.1 * sin(u.x * 6.0 + float(i) * 2.0)) c = i == 0 ? vec3(0.36, 0.52, 0.36) : vec3(0.92, 0.94, 0.98); if (length((u - vec2(0.5, 0.52)) * vec2(1.0, 1.3)) < 0.17) c = i == 0 ? vec3(0.55, 0.32, 0.2) : vec3(0.75, 0.2, 0.2); } } else c *= 1.0 - 0.35 * smoothstep(9.0, 0.0, box(p - vec2(3, 5), r, 4.0) - 5.0); }
  return c;
}
vec3 stageCloth(vec2 p) {
  float open = abs(p.x - 145.0) - 96.0 + 34.0 * smoothstep(60.0, 300.0, p.y) * 0.4 + 16.0 * smoothstep(40.0, 190.0, p.y); vec3 c = mix(vec3(0.09, 0.13, 0.30), vec3(0.22, 0.32, 0.58), smoothstep(0.0, 260.0, p.y));
  for (int i = 0; i < 9; i++) { vec2 s = vec2(56.0 + hash(vec2(i, 1)) * 180.0, 52.0 + hash(vec2(i, 2)) * 90.0), q = p - s; float a = atan(q.y, q.x), d = length(q) * (0.75 + 0.35 * cos(a * 5.0 + PI * 0.5)); c = mix(c, vec3(0.95, 0.80, 0.40), smoothstep(4.6, 3.6, d)); }
  c += vec3(0.5, 0.42, 0.25) * smoothstep(120.0, 0.0, length((p - vec2(145, 170)) * vec2(0.9, 1.2))) * 0.7;
  if (open > 0.0) { float f = sin(p.x * 0.42 + sin(p.y * 0.02) * 1.5) * 0.5 + 0.5; c = mix(vec3(0.26, 0.02, 0.05), vec3(0.78, 0.10, 0.14), f * f) ; c = mix(c, vec3(0.9, 0.7, 0.3), smoothstep(4.0, 2.0, abs(open - 3.0)) * 0.9); }
  c *= 1.0 - 0.4 * smoothstep(-14.0, 0.0, open) * step(open, 0.0);
  float hem = 42.0 + 12.0 * abs(sin(p.x * PI / 58.0)); if (p.y < hem) { float f = sin(p.x * PI / 9.6) * 0.5 + 0.5; c = mix(vec3(0.34, 0.03, 0.06), vec3(0.80, 0.12, 0.15), f); if (p.y > hem - 8.0) c = vec3(0.92, 0.72, 0.30) * (0.6 + 0.5 * step(0.4, fract(p.x / 2.6))); } else c *= 1.0 - 0.45 * smoothstep(16.0, 0.0, p.y - hem);
  return c;
}
vec3 rays(vec2 p) {
  vec2 q = p - vec2(145, 215); float a = atan(q.x, -q.y), k = fract(a / PI * 11.0 + 0.5); vec3 c = mix(vec3(0.13, 0.12, 0.34), vec3(0.24, 0.20, 0.50), smoothstep(0.46, 0.54, k)); c = mix(c, vec3(0.93, 0.62, 0.30), smoothstep(170.0, 20.0, length(q)) * 0.55);
  vec2 cell = floor(p / 34.0), u = p - (cell + 0.5) * 34.0 - (vec2(hash(cell), hash(cell + 7.0)) - 0.5) * 12.0; float b = atan(u.y, u.x) + hash(cell + 3.0) * 6.0, d = length(u) * (0.72 + 0.38 * cos(b * 5.0)); c = mix(c, vec3(1.0, 0.84, 0.42), smoothstep(5.0, 4.0, d));
  return c;
}
void main() { vec2 p = vUv * S; vec3 c = uWhich < 0.5 ? pond(p) : uWhich < 1.5 ? parlour(p) : uWhich < 2.5 ? stageCloth(p) : rays(p); float edge = min(min(p.x, S.x - p.x), p.y); outColor = vec4(c * (0.55 + 0.45 * smoothstep(0.0, 46.0, edge)) * (0.985 + 0.03 * noise(p * 1.3)), 1); }`;
// #endregion backdrop

// #region facade
export const FACADE = COMMON + `
uniform vec3 uPaint; const vec2 S = vec2(350.0, 505.0); const vec4 HOLE = vec4(30, 118, 290, 302);
void main() {
  vec2 p = vUv * S; float x = abs(p.x - 175.0);
  // Brick above the shop, with snow on the cornice.
  vec2 b = vec2(p.x / 25.0 + 0.5 * mod(floor(p.y / 9.0), 2.0), p.y / 9.0), f = fract(b); vec3 c = mix(vec3(0.24, 0.12, 0.10), vec3(0.36, 0.17, 0.13), hash(vec2(mod(floor(b.x), 14.0), floor(b.y)))) * (0.85 + 0.25 * noise(p * 0.8)); c = mix(c, vec3(0.20, 0.17, 0.18), smoothstep(0.10, 0.03, min(min(f.x, 1.0 - f.x) * 2.7, min(f.y, 1.0 - f.y))));
  if (p.y > 54.0) {
    float h = 0.0; vec2 g = vec2(0);                                                    // painted woodwork: a height, lit from the upper left
    #define BEV(d, w) { float q = clamp((d) / (w), 0.0, 1.0); h += q; }
    c = uPaint * (0.9 + 0.12 * noise(p * vec2(0.4, 0.06)));
    float board = box(p, vec4(12, 64, 326, 42), 4.0), riser = box(p, vec4(24, 432, 302, 62), 4.0); float flute = x > 149.0 && p.y > 126.0 && p.y < 418.0 ? sin((x - 149.0) / 26.0 * PI * 6.0) : 0.0;
    c *= 1.0 - 0.45 * step(board, 0.0); c *= 1.0 + 0.55 * smoothstep(1.5, 0.0, abs(board)) * (p.y > 85.0 ? 1.0 : -0.6); c *= 1.0 - 0.18 * step(riser, 0.0); c *= 1.0 + 0.4 * smoothstep(1.5, 0.0, abs(riser)) * (p.y > 465.0 ? 1.0 : -0.6);
    c *= 1.0 + 0.22 * flute; c *= 1.0 + 0.6 * smoothstep(1.2, 0.0, abs(p.y - 111.0)) - 0.5 * smoothstep(3.0, 0.0, abs(p.y - 115.0)); if (x > 145.0 && (abs(p.y - 122.0) < 5.0 || abs(p.y - 424.0) < 6.0)) c = uPaint * 1.35;
    c = mix(c, vec3(0.86, 0.66, 0.30), smoothstep(1.4, 0.5, abs(board + 5.0)));
    float hole = box(p, HOLE, 26.0); c = mix(c, vec3(0.80, 0.62, 0.30) * (0.65 + 0.5 * step(hole, 3.0)), smoothstep(6.5, 5.5, hole)); c += vec3(1.0, 0.66, 0.30) * 0.16 * exp(-max(hole, 0.0) / 16.0);
    // Snow on the sill, and a garland along the top.
    float sill = 420.0 - 5.0 - 6.0 * noise(vec2(p.x * 0.05, 3.0)); if (p.y > sill && p.y < 429.0 && x < 150.0) c = mix(vec3(0.72, 0.80, 0.94), vec3(1.0, 0.95, 0.88), smoothstep(429.0, sill, p.y));
    float swag = 114.0 + 11.0 * sin(fract((p.x - 5.0) / 85.0) * PI), needle = noise(vec2(p.x * 0.9 + p.y * 0.8, p.y * 0.25)) * 7.0; float gd = abs(p.y - swag) - 4.0 - needle; bool leaf = gd < 0.0;
    float a = hole < 0.0 && !(p.y > sill && p.y < 429.0) ? 0.0 : 1.0; if (leaf) { c = mix(vec3(0.03, 0.13, 0.08), vec3(0.16, 0.40, 0.22), noise(p * vec2(1.1, 0.7)) * smoothstep(9.0, -9.0, p.y - swag)); if (noise(p * 0.45) > 0.8) c = vec3(0.85, 0.9, 1.0); a = 1.0; }
    if (a == 0.0) { outColor = vec4(0); return; }
  } else c *= 0.8 + 0.2 * smoothstep(0.0, 40.0, p.y);
  float snow = 50.0 + 5.0 * noise(vec2(p.x * 0.06, 8.0)) - 6.0, drip = 58.0 + 7.0 * pow(abs(noise(vec2(p.x * 0.16, 5.0))), 2.0); if (p.y > snow && p.y < drip) c = mix(vec3(0.62, 0.72, 0.92), vec3(0.92, 0.95, 1.0), smoothstep(drip, snow, p.y));
  c *= mix(vec3(0.62, 0.70, 0.96), vec3(1.0), 0.45 + 0.4 * smoothstep(175.0, 90.0, 175.0 - x));     // night, with the lamps at the sides
  outColor = vec4(c, 1);
}`;
// #endregion facade

// #region look
export const LOOK = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex, uBaked, uTrail; uniform vec2 uSize; uniform float uTime, uAlpha; uniform int uKind; uniform vec4 uCrop, uA, uB; uniform vec3 uTint; uniform vec2 uShow;
` + COMMON + `
vec4 blurred(vec2 uv, vec2 r) { vec4 s = vec4(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(uTex, clamp(uv + vec2(x, y) * r, uCrop.xy, uCrop.xy + uCrop.zw)); return s / 9.0; }
vec4 flakes(vec2 p) {
  float s = 0.0; for (int i = 0; i < 4; i++) { float k = float(i), z = 26.0 + k * 15.0; vec2 q = p + vec2(sin(uTime * 0.4 + k * 2.0) * 9.0 - uA.x * (0.5 + k * 0.3), -uTime * (24.0 + k * 17.0)); vec2 c = floor(q / z), o = (vec2(hash(c + k * 31.0), hash(c + 77.0 + k * 13.0)) * 0.7 + 0.15) * z; float r = 0.7 + k * 0.62; s += smoothstep(r + 0.7 + k * 0.5, r * 0.3, length(q - c * z - o)) * step(0.35, hash(c + 5.0 + k)) * (0.75 - k * 0.09); }
  return vec4(vec3(0.94, 0.96, 1.0) * s, s);
}
void main() {
  if (vUv.x < uShow.x || vUv.x > uShow.y) discard;
  vec2 uv = uCrop.xy + vUv * uCrop.zw; vec4 c = vec4(0); vec2 q = vUv - 0.5;
  if (uKind == 0) { // a painted figure cut out of wood: its picture, lit from above, with a bright cut edge
    c = texture(uTex, uv); vec2 e = 1.4 / uSize; float rim = clamp(c.a - texture(uTex, uv + vec2(-e.x, -e.y)).a, 0.0, 1.0), low = clamp(c.a - texture(uTex, uv + e).a, 0.0, 1.0);
    c.rgb *= uTint * (1.12 - 0.28 * vUv.y); c.rgb += vec3(1.0, 0.86, 0.6) * rim * 0.45 * c.a; c.rgb *= 1.0 - 0.4 * low;
  } else if (uKind == 1) { float a = texture(uTex, uv).a; c = vec4(uTint * a, a); }                    // the wood behind the paint
  else if (uKind == 2) { float a = blurred(uv, uA.xy).a * (1.0 - uA.z * vUv.y); c = vec4(0, 0, 0, a); } // its shadow
  else if (uKind == 3) { float d = length(q) * 2.0; c = vec4(uTint * pow(max(1.0 - d, 0.0), uA.x) , 0.0); }    // light: added
  else if (uKind == 4) { c = texture(uBaked, vUv); c.rgb *= uTint; }
  else if (uKind == 5) { // the floor. uA.x: 0 ice, 1 snow with rails, 2 boards, 3 tiles
    vec2 p = vUv * vec2(290.0, 260.0); vec3 k;
    if (uA.x < 0.5) {
      float d = noise(p * 0.03) * 0.6 + noise(p * vec2(0.09, 0.3)) * 0.4; vec3 back = texture(uBaked, vec2(vUv.x + (noise(p * 0.2) - 0.5) * 0.02, clamp(0.70 - (1.0 - vUv.y) * 0.02 - vUv.y * 0.62, 0.02, 0.98))).rgb;
      k = mix(vec3(0.58, 0.74, 0.90), vec3(0.80, 0.90, 0.98), d) * 0.62 + back * 0.42; float cut = texture(uTrail, vUv).r, cutUp = texture(uTrail, vUv - vec2(0.002, 0.004)).r; k += (cut - cutUp) * 0.5 + cut * 0.42;
      float bank = min(min(p.x, 290.0 - p.x) * 1.2, min(p.y, 260.0 - p.y)) - 16.0 - 14.0 * noise(p * 0.05); k = mix(vec3(0.93, 0.95, 1.0) * (0.86 + 0.14 * noise(p * 0.12)), k, smoothstep(0.0, 5.0, bank)); k *= 1.0 - 0.25 * smoothstep(9.0, 0.0, abs(bank - 4.0)) * step(3.0, bank);
    } else if (uA.x < 1.5) {
      k = mix(vec3(0.84, 0.88, 0.98), vec3(1.0, 0.98, 0.94), noise(p * 0.05)) * (0.93 + 0.07 * noise(p * 0.5));
      for (int i = 0; i < 2; i++) { float d = p.y - (i == 0 ? uA.y : uA.z); if (abs(d) < 15.0) { float tie = step(0.55, fract(p.x / 12.0)); k = mix(k, vec3(0.34, 0.22, 0.14), tie * step(abs(d), 12.0)); k = mix(k, vec3(0.80, 0.78, 0.74), smoothstep(2.6, 1.8, abs(abs(d) - 7.0))); k *= 1.0 - 0.2 * step(abs(abs(d) - 7.0 - 2.8), 0.9); } }
    } else if (uA.x < 2.5) { float n = floor(p.x / 24.0); k = mix(vec3(0.42, 0.24, 0.12), vec3(0.58, 0.35, 0.18), hash(vec2(n, 2.0))) * (0.8 + 0.3 * noise(vec2(p.x * 0.5, p.y * 0.03 + n * 9.0))); k *= 0.6 + 0.4 * smoothstep(0.0, 0.06, fract(p.x / 24.0)); k += vec3(1.0, 0.75, 0.4) * 0.22 * smoothstep(0.6, 0.0, length(q * vec2(1.0, 1.4))); }
    else { vec2 t = floor(p / vec2(29.0, 32.5)); k = mod(t.x + t.y, 2.0) < 0.5 ? vec3(0.86, 0.80, 0.68) : vec3(0.52, 0.12, 0.16); k *= 0.92 + 0.1 * noise(p * 0.4); }
    c = vec4(k * uTint * (0.55 + 0.5 * vUv.y), 1);
  } else if (uKind == 6) { // a side wall. u runs front to back
    vec3 k = uTint * mix(0.95, 0.5, vUv.x) * (0.9 + 0.1 * noise(vUv * vec2(9.0, 60.0))); k *= 1.0 - 0.25 * smoothstep(0.03, 0.0, abs(fract(vUv.x * 3.0) - 0.5));
    for (int i = 0; i < 2; i++) { float z = i == 0 ? uA.x : uA.y; if (z > 0.0) { vec2 m = vec2((vUv.x - z) * 260.0, (vUv.y - 1.0) * 302.0); float d = m.y < -44.0 ? length(m - vec2(0, -44)) - 26.0 : abs(m.x) - 26.0; k = mix(k, vec3(0.50, 0.30, 0.16) * (0.8 + 0.3 * step(0.5, fract(m.y / 9.0))), smoothstep(8.0, 7.0, d)); k = mix(k, vec3(0.10, 0.09, 0.08), smoothstep(1.0, 0.0, d)); } }
    c = vec4(k, 1);
  } else if (uKind == 7) { // the glass: a street reflected in it, frost in the corners
    vec2 p = vUv * vec2(290.0, 302.0), e = min(p, vec2(290.0, 302.0) - p); float corner = length(max(vec2(74.0) - e, 0.0)); float fern = noise(p * 0.11) * 0.5 + noise(p * vec2(0.5, 0.24) + noise(p * 0.2) * 3.0) * 0.5; float frost = smoothstep(56.0, 104.0, corner + fern * 26.0) * (0.45 + 0.55 * fern) * step(p.y, 400.0);
    float band = smoothstep(0.09, 0.0, abs(q.x * 0.8 + q.y * 0.45 - uA.x)) * 0.075 + smoothstep(0.03, 0.0, abs(q.x * 0.8 + q.y * 0.45 - uA.x - 0.15)) * 0.05; c = vec4(vec3(0.86, 0.93, 1.0) * (frost * 0.72 + band), frost * 0.55);
  } else if (uKind == 8) { // the pavement: trodden snow, with the light from each window lying on it
    vec2 p = vec2(uA.x + (vUv.x - 0.5) * uA.y, vUv.y * 300.0); vec3 k = mix(vec3(0.26, 0.33, 0.55), vec3(0.40, 0.48, 0.70), noise(p * 0.05) * 0.6 + noise(p * vec2(0.3, 0.16)) * 0.4); vec2 st = vec2(p.x / 60.0 + 0.5 * floor(p.y / 46.0), p.y / 46.0), f = abs(fract(st) - 0.5); k *= 1.0 - 0.16 * smoothstep(0.47, 0.5, max(f.x, f.y)) * smoothstep(0.35, 0.6, noise(p * 0.04));
    float w = mod(p.x, 350.0) - 175.0, spread = 132.0 + p.y * 0.42; float pool = smoothstep(spread, spread - 46.0 - p.y * 0.2, abs(w)) * exp(-p.y / 170.0) * smoothstep(-6.0, 22.0, p.y); k = mix(k, vec3(1.0, 0.76, 0.46) * (0.84 + 0.2 * noise(p * 0.09)), pool * 0.85);
    vec2 g = p - vec2(floor(p.x / 26.0) * 26.0 + 13.0, 118.0 + 13.0 * step(0.5, fract(p.x / 52.0)) + 10.0 * sin(p.x * 0.01)); k *= 1.0 - 0.3 * smoothstep(1.0, 0.6, length(g / vec2(7.0, 4.0))); k *= 0.72 + 0.28 * smoothstep(0.0, 14.0, p.y); c = vec4(k + step(0.988, hash(floor(p * 0.7))) * 0.22, 1);
  } else if (uKind == 9) { // gold leaf on the sign. The glint moves as you walk past
    float a = texture(uTex, uv).a; vec2 e = 1.0 / uSize; float up = texture(uTex, uv - e).a, dn = texture(uTex, uv + e).a; float g = 0.5 + 0.5 * sin((vUv.x * 2.2 - vUv.y * 0.35 + uA.x) * 3.2); vec3 k = mix(vec3(0.62, 0.42, 0.14), vec3(1.0, 0.86, 0.48), 0.35 + 0.65 * g * g); k += vec3(1.0, 0.9, 0.65) * (clamp(a - up, 0.0, 1.0) * 0.6 + pow(g, 14.0) * 0.5) - clamp(a - dn, 0.0, 1.0) * 0.35; float sh = texture(uTex, uv - 1.8 * e).a; c = vec4(k * a, max(a, sh * 0.65));
  } else if (uKind == 10) c = texture(uTex, uv);
  else if (uKind == 11) c = flakes(vUv * uA.yz);
  else if (uKind == 12) { // Jack's spring
    float turns = 7.0, y = vUv.y * turns, w = sin(y * PI * 2.0); float d = abs(q.x - w * 0.36); float slope = uA.x / 40.0; float r = 0.07 * (1.0 + abs(cos(y * PI * 2.0)) * slope * 0.6); float a = smoothstep(r, r * 0.6, d), front = 0.5 + 0.5 * cos(y * PI * 2.0); vec3 k = mix(vec3(0.34, 0.36, 0.42), vec3(0.92, 0.94, 1.0), front) * (0.6 + 0.6 * smoothstep(r, 0.0, d)); c = vec4(k * a, a);
  } else if (uKind == 13) { float d = length(q) * 2.0, a = smoothstep(1.0, 0.2, d + (noise(vUv * 5.0 + uA.x) - 0.5) * 0.5) * uAlpha; c = vec4(uTint * a, a); outColor = c; return; }
  else if (uKind == 14) { // a street lamp, 60 by 420
    vec2 p = vec2(q.x * 60.0, vUv.y * 420.0); float post = p.y > 74.0 ? abs(p.x) - (p.y > 380.0 ? 9.0 - (p.y < 392.0 ? 3.0 : 0.0) : 3.2) : 9.0; post = min(post, max(abs(p.x) - 14.0, abs(p.y - 92.0) - 1.6)); post = min(post, box(p, vec4(-6, 70, 12, 6), 2.0));
    float t = clamp((p.y - 24.0) / 46.0, 0.0, 1.0), glass = max(abs(p.x) - mix(15.0, 9.0, t), abs(p.y - 47.0) - 23.0), cap = max(abs(p.x) - (p.y - 6.0) * 1.0, abs(p.y - 15.0) - 9.0); float iron = min(post, min(cap, abs(glass) - 1.3)); iron = min(iron, max(abs(p.x) - 0.8, abs(p.y - 47.0) - 23.0));
    float a = smoothstep(0.6, -0.4, iron), g = smoothstep(0.4, -0.4, glass); vec3 k = vec3(0.05, 0.07, 0.10) + vec3(0.30, 0.22, 0.12) * smoothstep(3.2, 1.0, abs(p.x + 1.6)); if (cap < 0.0 && p.y < 13.0) k = vec3(0.86, 0.9, 1.0);
    vec3 fl = vec3(1.0, 0.78, 0.42) * (0.8 + 0.7 * exp(-dot(p - vec2(0, 52), p - vec2(0, 52)) / 60.0)); c = vec4(mix(fl * g * 0.92, k, a), max(a, g * 0.92));
  } else if (uKind == 15) { // the crank: a brass wheel with a handle, seen from the front
    vec2 p = q * 60.0; float d = length(p), rim = abs(d - 19.0) - 2.6, sp = 9.0; for (int i = 0; i < 3; i++) { float a = uA.x + float(i) * PI / 3.0; sp = min(sp, max(abs(dot(p, vec2(-sin(a), cos(a)))) - 1.4, d - 19.0)); } float k = min(min(rim, sp), d - 4.5); vec2 h = p - 19.0 * vec2(cos(uA.x), sin(uA.x)); float knob = length(h) - 6.5; float a = smoothstep(0.5, -0.5, min(k, knob)); vec3 col = mix(vec3(0.55, 0.38, 0.14), vec3(1.0, 0.85, 0.45), smoothstep(12.0, -12.0, p.x + p.y)); if (knob < 0.0) col = mix(vec3(0.45, 0.06, 0.08), vec3(0.95, 0.25, 0.25), smoothstep(6.0, -6.0, h.x + h.y)); c = vec4(col * a, a);
  } else if (uKind == 16) c = vec4(uTint * (1.0 - 0.3 * vUv.y), 1);                                      // a plain painted side
  else if (uKind == 17) { float d = min(abs(vUv.x - 0.5), 0.5) * 2.0, a = smoothstep(1.0, 0.86, max(d, abs(q.y) * 2.0)); c = vec4(uTint * (0.75 + 0.4 * smoothstep(0.7, 0.2, vUv.y)), 1); vec2 st = q * vec2(uA.x, uA.y); float s = abs(st.x) + abs(st.y); c.rgb = mix(c.rgb, vec3(1.0, 0.82, 0.4), smoothstep(13.0, 12.0, s) * (0.35 + 0.65 * smoothstep(8.0, 9.0, s))); c.rgb = mix(c.rgb, vec3(1.0, 0.82, 0.4), smoothstep(1.2, 0.4, abs(max(abs(st.x) - uA.x * 0.5, abs(st.y) - uA.y * 0.5) + 5.0))); }
  outColor = c * uAlpha;
}`;
// #endregion look

// #region trail
/** The marks her skates leave: last frame's marks, a little fainter now and then, plus one short stroke. */
export const TRAIL = `uniform sampler2D uOld; uniform vec4 uStroke; uniform float uFade, uDown;
void main() { vec2 S = vec2(290.0, 260.0), p = vUv * S, a = uStroke.xy, b = uStroke.zw, d = b - a; float t = clamp(dot(p - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0); float s = smoothstep(1.5, 0.4, length(p - a - d * t)) * uDown; outColor = vec4(max(texture(uOld, vUv).r - uFade, s * 0.85), 0, 0, 1); }`;
// #endregion trail
