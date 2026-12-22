// sim-gl.js: extra passes for a page whose shader needs a simulation behind it. It makes no context of
// its own: it takes the WebGL 2 context of the page's one ElementGL stage and adds programs, float
// render targets and full-target passes to it.
//
//   const sim = new SimGL(stage.gl);
//   const step = sim.program(`...fragment source...`);          // in vec2 vUv; (0,0 is the top left)
//   const grid = sim.pair(256, 256, 'rgba16f');                 // two targets, for read and write
//   sim.run(step, grid.write, { uState: grid.read, uDt: 0.016 }); grid.swap();
//   sim.run(show, null, { uState: grid.read, uPage: stage.upload(form) });   // null is the canvas
//
// Uniform values: a number, an array of 2, 3 or 4 numbers, { int: n }, { list: [...], size: 3 }, or
// anything with a `tex` (a target, or what ElementGL's upload() returns). Every texture this file
// makes has its row 0 at the top, like an element's picture, so one vUv reads all of them.
// After a lost context, throw this away and make a new one in onRestored.

const VERTEX = `#version 300 es
in vec2 aPos;
uniform float uFlip;
out vec2 vUv;
void main() { vUv = aPos; vec2 p = aPos * 2.0 - 1.0; gl_Position = vec4(p.x, p.y * uFlip, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 outColor;
`;

export class SimGL {
  constructor(gl) {
    this.gl = gl;
    // Rendering to a float texture is optional in WebGL 2. `float` says whether this device can.
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  program(fragment) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    return { p, at: new Map() };
  }

  /** One render target. Formats: 'rgba8', 'rgba16f'. */
  target(w, h, format = 'rgba8', filter = 'linear') {
    const gl = this.gl, tex = gl.createTexture(), f = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (format === 'rgba16f') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok && !gl.isContextLost()) throw new Error(`This GPU can't render to ${format}`);
    return { tex, fbo, w, h };
  }

  pair(w, h, format, filter) {
    const two = { read: this.target(w, h, format, filter), write: this.target(w, h, format, filter), w, h };
    two.swap = () => { [two.read, two.write] = [two.write, two.read]; };
    return two;
  }

  free(...targets) {
    for (const t of targets) for (const one of t?.read ? [t.read, t.write] : t ? [t] : []) { this.gl.deleteTexture(one.tex); this.gl.deleteFramebuffer(one.fbo); }
  }

  /** The pixels of a small rgba8 target, row 0 at the top. It stalls the GPU, so ask once per change. */
  read(target) {
    const gl = this.gl, out = new Uint8Array(target.w * target.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.readPixels(0, 0, target.w, target.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  /** Run a program over a whole target, or over the canvas when the target is null. */
  run(program, target, uniforms = {}) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
    gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(program.p);
    gl.bindVertexArray(this.vao);
    const loc = (name) => { let l = program.at.get(name); if (l === undefined) { l = gl.getUniformLocation(program.p, name); program.at.set(name, l); } return l; };
    gl.uniform1f(loc('uFlip'), target ? 1 : -1);
    let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) {
      const l = loc(name);
      if (l === null) continue;
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (Array.isArray(v)) gl[`uniform${v.length}f`](l, ...v);
      else if (v.list) gl[`uniform${v.size}fv`](l, v.list);
      else if ('int' in v) gl.uniform1i(l, v.int);
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, unit++); }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
