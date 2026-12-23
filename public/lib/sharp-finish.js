// sharp-finish.js: draws a heavy scene at fewer pixels than the screen has, and puts the page's controls on top at
// full size, so that their text stays sharp. A phone has 9 pixels for each CSS pixel, and a soft picture doesn't need them.
//
//   const finish = new SharpFinish(sim, W, H, w, 1.9);                    // at most 1.9 pixels across for each CSS pixel
//   finish.run(look, { ...uniforms }, { page: tex, from: 446, tint: [1, 1, 1] });   // the controls are below 446
//   finish.free();
const SHOW = `
uniform sampler2D uScene, uPage; uniform float uFrom; uniform vec3 uTint;
void main() { vec3 c = texture(uScene, vUv).rgb; if (vUv.y > uFrom) { vec4 t = texture(uPage, vUv); c = c * (1.0 - t.a) + t.rgb * uTint; } outColor = vec4(c, 1); }`;

export class SharpFinish {
  constructor(sim, W, H, w, most = 1.9) {
    const by = Math.min(most, w / W); this.sim = sim; this.H = H; this.show = sim.program(SHOW); this.scene = sim.target(Math.round(W * by), Math.round(H * by));
  }
  run(look, uniforms, { page, from, tint = [1, 1, 1] }) {
    this.sim.run(look, this.scene, uniforms); this.sim.run(this.show, null, { uScene: this.scene, uPage: page, uFrom: from / this.H, uTint: tint });
  }
  free() { this.sim.free(this.scene); this.sim.gl.deleteProgram(this.show.p); }
}
