// instances.js: draws many copies of one small shape with one call, into a target made by sim-gl.js, and gives a
// scene of solid things a depth buffer and smooth edges.
//
//   const ants = new Instances(sim, vertex, fragment, { aPlace: 4, aLook: 2 }, 500);   // the floats that each copy has
//   ants.data.set([...], i * ants.stride);
//   ants.draw(target, count, { uSize: [W, H] });                       // four corners each, blended
//   ants.draw(target, count, { uSize }, { verts: 30, solid: true });   // triangles, with a depth test
//
//   const smooth = new Smooth(sim, w, h);     // 4 samples for each pixel, and depth
//   smooth.clear(); ...draw into smooth...; smooth.into(target);
//
// The shaders are whole ones, with their own #version line. In a target, clip space is place / size * 2 - 1.

// #region instances
export class Instances {
  constructor(sim, vertex, fragment, floats, most) {
    const gl = this.gl = sim.gl, p = this.p = gl.createProgram(); this.at = new Map(); this.stride = Object.values(floats).reduce((a, b) => a + b, 0); this.data = new Float32Array(most * this.stride);
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW); let from = 0;
    for (const [name, n] of Object.entries(floats)) { const l = gl.getAttribLocation(p, name); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, this.stride * 4, from * 4); gl.vertexAttribDivisor(l, 1); } from += n; }
    gl.bindVertexArray(null);
  }
  draw(target, count, uniforms = {}, { verts = 4, solid = false } = {}) {
    if (!count) return; const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null); gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, count * this.stride)); let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) { let l = this.at.get(name); if (l === undefined) this.at.set(name, l = gl.getUniformLocation(this.p, name)); if (l === null) continue; if (typeof v === 'number') gl.uniform1f(l, v); else if (Array.isArray(v)) gl[`uniform${v.length}f`](l, ...v); else if (v.list) gl[`uniform${v.size}fv`](l, v.list); else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, unit++); } }
    // The colours have to be multiplied by their alpha already.
    if (solid) gl.enable(gl.DEPTH_TEST); else { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } gl.drawArraysInstanced(solid ? gl.TRIANGLES : gl.TRIANGLE_STRIP, 0, verts, count); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  free() { this.gl.deleteProgram(this.p); this.gl.deleteVertexArray(this.vao); this.gl.deleteBuffer(this.buffer); }
}
// #endregion instances

// #region smooth
export class Smooth {
  constructor(sim, w, h, samples = 4) {
    const gl = this.gl = sim.gl; Object.assign(this, { w, h, fbo: gl.createFramebuffer(), color: gl.createRenderbuffer(), depth: gl.createRenderbuffer() }); const n = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES)); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    for (const [b, format, where] of [[this.color, gl.RGBA8, gl.COLOR_ATTACHMENT0], [this.depth, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, b); }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (!ok && !gl.isContextLost()) throw new Error("This GPU can't make a smooth target with depth");
  }
  clear() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  into(target) { const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, target.w, target.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  free() { const gl = this.gl; gl.deleteFramebuffer(this.fbo); gl.deleteRenderbuffer(this.color); gl.deleteRenderbuffer(this.depth); }
}
// #endregion smooth
