// spark-quads.js: draws a list of short bright lines into a SimGL target, adding their light to what's there.
//
//   const sparks = new SparkQuads(sim, 400);                        // the most lines in one go
//   sparks.draw(target, [[x0, y0, x1, y1, wide, r, g, b], …], W, H);    // in CSS pixels, target null is the canvas
//   sparks.free();
// A line is brightest at its second end, so give it the place where the spark is now last.
const VERTEX = `#version 300 es
in vec4 aLine; in vec4 aLook; uniform vec2 uSize; uniform float uFlip; out vec3 vAt; out vec3 vColour;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1), way = aLine.zw - aLine.xy; float len = max(length(way), 0.01); way /= len; vec2 off = vec2(-way.y, way.x);
  vec2 p = mix(aLine.xy - way * aLook.x, aLine.zw + way * aLook.x, corner.x) + off * (corner.y * 2.0 - 1.0) * aLook.x; vAt = vec3(corner.x, corner.y * 2.0 - 1.0, 0.0); vColour = aLook.yzw; vec2 c = p / uSize * 2.0 - 1.0; gl_Position = vec4(c.x, c.y * uFlip, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float; in vec3 vAt; in vec3 vColour; out vec4 outColor; void main() { float side = 1.0 - abs(vAt.y); outColor = vec4(vColour * side * side * vAt.x * vAt.x, 0.0); }`;

export class SparkQuads {
  constructor(sim, most = 300) {
    const gl = this.gl = sim.gl, p = this.p = gl.createProgram(); this.data = new Float32Array(most * 8); this.most = most;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, at] of [['aLine', 0], ['aLook', 16]]) { const l = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, at); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null); this.size = gl.getUniformLocation(p, 'uSize'); this.flip = gl.getUniformLocation(p, 'uFlip');
  }
  draw(target, lines, W, H) {
    const gl = this.gl, n = Math.min(lines.length, this.most); if (!n) return; for (let i = 0; i < n; i++) this.data.set(lines[i], i * 8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null); gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight); gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, n * 8));
    gl.uniform2f(this.size, W, H); gl.uniform1f(this.flip, target ? 1 : -1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  free() { this.gl.deleteProgram(this.p); this.gl.deleteVertexArray(this.vao); this.gl.deleteBuffer(this.buffer); }
}
