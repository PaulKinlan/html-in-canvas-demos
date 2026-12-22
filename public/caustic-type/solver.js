// solver.js: works out the glass. Given a picture of how bright each point of the table should be, it finds
// a smooth surface that sends the light there. It's an optimal transport problem (Monge-Ampere): if light
// from x lands at x + grad(p), then det(I + Hess p) has to be 1 / brightness at the place it lands.
// One step rewrites that as a Poisson equation (Benamou, Froese and Oberman, 2010) and solves the
// Poisson equation with one multigrid V-cycle, all in fragment shaders. Lengths are in grid cells.
const FETCH = `
float at(sampler2D s, ivec2 c) { return texelFetch(s, clamp(c, ivec2(0), textureSize(s, 0) - 1), 0).r; }
float round4(sampler2D s, ivec2 c) { return at(s, c + ivec2(1, 0)) + at(s, c - ivec2(1, 0)) + at(s, c + ivec2(0, 1)) + at(s, c - ivec2(0, 1)); }
`;
// #region target
// How bright the table should be: the page's ink, over a floor of light that always leaks through.
const TARGET = `
uniform sampler2D uPage, uOld; uniform float uBlend, uFloor;
float ink(vec2 p) { vec4 t = texture(uPage, p); return max(t.r, max(t.g, t.b)); }
void main() {
  vec2 e = 0.62 / vec2(textureSize(uOld, 0)); float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += ink(vUv + vec2(x, y) * e) * float((2 - abs(x)) * (2 - abs(y)));
  outColor = vec4(mix(texture(uOld, vUv).r, uFloor + (1.0 - uFloor) * s / 16.0, uBlend));
}`;
const SMALLER = `
uniform sampler2D uFrom;
void main() { vec2 e = 1.0 / vec2(textureSize(uFrom, 0)); float s = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += texture(uFrom, vUv + (vec2(x, y) * 2.0 - 3.0) * e).r; outColor = vec4(s / 16.0); }`;
const MEAN = `
uniform sampler2D uFrom;
void main() { ivec2 n = textureSize(uFrom, 0); float s = 0.0; for (int y = 0; y < n.y; y++) for (int x = 0; x < n.x; x++) s += texelFetch(uFrom, ivec2(x, y), 0).r; outColor = vec4(s / float(n.x * n.y)); }`;
// #endregion target
// #region surface
// How far the surface is from right, at each cell.
const WRONG = `
uniform sampler2D uP, uTarget, uMean; ${FETCH}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); float p = at(uP, c), l = at(uP, c - ivec2(1, 0)), r = at(uP, c + ivec2(1, 0)), u = at(uP, c - ivec2(0, 1)), d = at(uP, c + ivec2(0, 1));
  float xx = l + r - 2.0 * p, yy = u + d - 2.0 * p, xy = (at(uP, c + 1) + at(uP, c - 1) - at(uP, c + ivec2(1, -1)) - at(uP, c + ivec2(-1, 1))) * 0.25;
  vec2 lands = (gl_FragCoord.xy + 0.5 * vec2(r - l, d - u)) / vec2(textureSize(uP, 0));
  float bright = max(0.01, texture(uTarget, lands).r / texelFetch(uMean, ivec2(0), 0).r);
  float want = sqrt((1.0 + xx) * (1.0 + xx) + (1.0 + yy) * (1.0 + yy) + 2.0 * xy * xy + 2.0 / bright) - 2.0;
  outColor = vec4(want - xx - yy);
}`;
// The parts of a multigrid cycle: smooth, hand the leftover error to a grid half the size, bring the answer back.
const SMOOTH = `
uniform sampler2D uX, uB; uniform float uFirst; ${FETCH}
void main() { ivec2 c = ivec2(gl_FragCoord.xy); float b = at(uB, c); outColor = vec4(uFirst > 0.5 ? -0.2 * b : mix(at(uX, c), (round4(uX, c) - b) * 0.25, 0.8)); }`;
const DOWN = `
uniform sampler2D uX, uB; ${FETCH}
float left(ivec2 c) { return at(uB, c) - round4(uX, c) + 4.0 * at(uX, c); }
void main() { ivec2 c = ivec2(gl_FragCoord.xy) * 2; outColor = vec4(left(c) + left(c + ivec2(1, 0)) + left(c + ivec2(0, 1)) + left(c + 1)); }`;
const UP = `
uniform sampler2D uX, uSmall; ${FETCH}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), k = c / 2, o = (c - k * 2) * 2 - 1;
  outColor = vec4(at(uX, c) + (9.0 * at(uSmall, k) + 3.0 * at(uSmall, k + ivec2(o.x, 0)) + 3.0 * at(uSmall, k + ivec2(0, o.y)) + at(uSmall, k + o)) / 16.0);
}`;
const LEVEL = `
uniform sampler2D uB; ${FETCH}
void main() { ivec2 n = textureSize(uB, 0); float s = 0.0; for (int y = 0; y < n.y; y++) for (int x = 0; x < n.x; x++) s += texelFetch(uB, ivec2(x, y), 0).r; outColor = vec4(at(uB, ivec2(gl_FragCoord.xy)) - s / float(n.x * n.y)); }`;
const ADD = `
uniform sampler2D uP, uX; ${FETCH}
void main() { ivec2 c = ivec2(gl_FragCoord.xy); outColor = vec4(at(uP, c) + 0.7 * at(uX, c)); }`;

export class Glass {
  /** w and h must halve down to about 4 by 5: 512 by 640, or 256 by 320. */
  constructor(sim, w = 512, h = 640) {
    this.sim = sim; this.w = w; this.h = h; this.fresh = true;
    if (!sim.gl.getExtension('EXT_color_buffer_float')) throw new Error("this GPU can't draw to a 32 bit float texture");
    this.P = Object.fromEntries(Object.entries({ TARGET, SMALLER, MEAN, WRONG, SMOOTH, DOWN, UP, LEVEL, ADD }).map(([k, v]) => [k, sim.program(v)]));
    this.target = sim.pair(w, h, 'rgba16f');
    this.small = [sim.target(w / 8, h / 8, 'rgba16f'), sim.target(w / 64, h / 64, 'rgba16f'), sim.target(1, 1, 'rgba16f')];
    this.p = this.#two(w, h);
    this.grids = [];
    for (; w >= 4; w /= 2, h /= 2) this.grids.push({ x: this.#two(w, h), b: this.#one(w, h), w, h });
    this.level = this.#one(w * 2, h * 2);
  }
  /** One 32 bit float channel. Half floats can't hold the second differences of a surface this wide. */
  #one(w, h) {
    const gl = this.sim.gl, t = this.sim.target(1, 1, 'rgba8', 'nearest');
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return Object.assign(t, { w, h });
  }
  #two(w, h) { const t = { read: this.#one(w, h), write: this.#one(w, h) }; t.swap = () => { [t.read, t.write] = [t.write, t.read]; }; return t; }

  /** Move the wanted brightness towards the page's picture. blend 1 jumps there. */
  aim(uPage, blend) {
    const { sim, P, target, small } = this;
    sim.run(P.TARGET, target.write, { uPage, uOld: target.read, uBlend: this.fresh ? 1 : blend, uFloor: this.fresh ? 1 : 0.08 }); target.swap();
    sim.run(P.SMALLER, small[0], { uFrom: target.read }); sim.run(P.SMALLER, small[1], { uFrom: small[0] }); sim.run(P.MEAN, small[2], { uFrom: small[1] });
    this.fresh = false;
  }
  get mean() { return this.small[2]; }

  /** One correction of the whole surface. */
  step() {
    const { sim, P, p, grids } = this;
    sim.run(P.WRONG, grids[0].b, { uP: p.read, uTarget: this.target.read, uMean: this.mean });
    this.#cycle(0);
    sim.run(P.ADD, p.write, { uP: p.read, uX: grids[0].x.read }); p.swap();
  }
  #cycle(i) {
    const { sim, P, grids } = this, g = grids[i], last = i === grids.length - 1;
    let b = g.b;
    const smooth = (n, first) => { for (let k = 0; k < n; k++) { sim.run(P.SMOOTH, g.x.write, { uX: g.x.read, uB: b, uFirst: first && !k ? 1 : 0 }); g.x.swap(); } };
    if (last) { sim.run(P.LEVEL, this.level, { uB: b }); b = this.level; smooth(12, true); return; }
    smooth(2, true);
    sim.run(P.DOWN, grids[i + 1].b, { uX: g.x.read, uB: b });
    this.#cycle(i + 1);
    sim.run(P.UP, g.x.write, { uX: g.x.read, uSmall: grids[i + 1].x.read }); g.x.swap();
    smooth(2, false);
  }
}
// #endregion surface
