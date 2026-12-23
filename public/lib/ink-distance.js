// ink-distance.js: how far every point of a page is from the nearest ink, worked out on the GPU. It takes an
// element's texture and a SimGL (sim-gl.js), and fills one float target:
//
//   const ink = new InkDistance(sim, W, H, 1.5);     // W and H in CSS pixels, 1.5 cells for each of them
//   ink.update(page);                                // after a paint event that names the element
//   ink.map                                          // x: CSS pixels to the edge of the ink, less than 0 inside it
//                                                    // y, z: the direction away from the ink, w: how much ink is here
//   ink.free();
//
// It uses jump flooding: every cell asks its neighbours which ink they think is nearest, first a long way off
// and then closer and closer. Ink means the page's alpha, so the element must have no background.
const SEED = `
uniform sampler2D uPage; uniform vec2 uCells;
void main() { float a = texture(uPage, vUv).a; vec2 at = gl_FragCoord.xy; outColor = a > 0.5 ? vec4(at, -9999.0, -9999.0) : vec4(-9999.0, -9999.0, at); }`;
const JUMP = `
uniform sampler2D uFrom; uniform float uFar;
void main() {
  vec2 at = gl_FragCoord.xy; ivec2 top = textureSize(uFrom, 0) - 1; vec4 best = vec4(-9999.0); vec2 least = vec2(1e9);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 c = ivec2(at) + ivec2(x, y) * int(uFar); if (any(lessThan(c, ivec2(0))) || any(greaterThan(c, top))) continue; vec4 s = texelFetch(uFrom, c, 0); vec2 d = vec2(distance(s.xy, at), distance(s.zw, at)); if (d.x < least.x) { least.x = d.x; best.xy = s.xy; } if (d.y < least.y) { least.y = d.y; best.zw = s.zw; } }
  outColor = best;
}`;
const MAP = `
uniform sampler2D uFrom, uPage; uniform float uCell;
void main() {
  vec2 at = gl_FragCoord.xy; vec4 s = texelFetch(uFrom, ivec2(at), 0); float out1 = distance(s.xy, at), in1 = distance(s.zw, at), d = out1 > 0.1 ? min(out1, 1500.0) - 0.5 : 0.5 - min(in1, 1500.0); vec2 way = out1 > 0.1 ? at - s.xy : s.zw - at;
  outColor = vec4(d * uCell, length(way) > 0.01 && length(way) < 5000.0 ? normalize(way) : vec2(0, -1), texture(uPage, vUv).a);
}`;
const SOFT = `
uniform sampler2D uFrom; uniform vec2 uStep; void main() { vec4 s = vec4(0); float w = 0.0; for (int i = -3; i <= 3; i++) { float k = exp(-float(i * i) / 4.0); s += texture(uFrom, vUv + uStep * float(i)) * k; w += k; } outColor = s / w; }`;

export class InkDistance {
  /** `soft` is how many times the distances are smoothed. That rounds off the creases between two letters. */
  constructor(sim, W, H, cells = 1, soft = 0) {
    const w = Math.round(W * cells), h = Math.round(H * cells); Object.assign(this, { sim, w, h, cells, soft });
    this.programs = [SEED, JUMP, MAP, SOFT].map((f) => sim.program(f));
    this.flood = sim.pair(w, h, 'rgba16f', 'nearest'); this.maps = sim.pair(w, h, 'rgba16f');
  }
  get map() { return this.maps.read; }
  update(page) {
    const { sim, flood, maps } = this, [seed, jump, map, soft] = this.programs;
    sim.run(seed, flood.write, { uPage: page, uCells: [this.w, this.h] }); flood.swap();
    for (let far = 2 ** Math.floor(Math.log2(Math.max(this.w, this.h) - 1)); far >= 1; far /= 2) { sim.run(jump, flood.write, { uFrom: flood.read, uFar: far }); flood.swap(); }
    sim.run(jump, flood.write, { uFrom: flood.read, uFar: 1 }); flood.swap();
    sim.run(map, maps.write, { uFrom: flood.read, uPage: page, uCell: 1 / this.cells }); maps.swap();
    for (let i = 0; i < this.soft; i++) for (const uStep of [[1 / this.w, 0], [0, 1 / this.h]]) { sim.run(soft, maps.write, { uFrom: maps.read, uStep }); maps.swap(); }
  }
  free() { this.sim.free(this.flood, this.maps); for (const p of this.programs) this.sim.gl.deleteProgram(p.p); }
}
