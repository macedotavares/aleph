// A WebGL2 renderer written for the measure: nodes as instanced discs, edges
// as 1px lines through an index buffer over the node positions (each end in
// its node's colour, so a gradient comes free), or as instanced quads of a
// set width reading the positions from a texture. Positions live on the GPU;
// a layout step uploads them in one call.
import { DPR, H, W, colour, radius, type Camera, type Graph } from './common.js'

const NODE_VS = `#version 300 es
in vec2 corner;
in vec2 pos;
in float rad;
in vec4 col;
uniform vec2 view;
uniform vec3 cam;
out vec2 vOff;
out float vR;
out vec4 vCol;
void main() {
  // The app's semantic zoom, simplified: a node grows with the camera to 1x.
  float r = max(rad * min(cam.x, 1.0), 0.75);
  vec2 off = corner * (r + 1.0);
  vec2 s = pos * cam.x + cam.yz + off;
  vec2 c = s / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vOff = off; vR = r; vCol = col;
}`
const NODE_FS = `#version 300 es
precision mediump float;
in vec2 vOff;
in float vR;
in vec4 vCol;
out vec4 o;
void main() {
  float a = clamp(vR + 0.5 - length(vOff), 0.0, 1.0);
  if (a <= 0.0) discard;
  o = vec4(vCol.rgb, vCol.a * a);
}`
const LINE_VS = `#version 300 es
in vec2 pos;
in vec4 col;
uniform vec2 view;
uniform vec3 cam;
uniform float alpha;
out vec4 vCol;
void main() {
  vec2 c = (pos * cam.x + cam.yz) / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vCol = vec4(col.rgb, alpha);
}`
const LINE_FS = `#version 300 es
precision mediump float;
in vec4 vCol;
out vec4 o;
void main() { o = vCol; }`
const POINT_VS = `#version 300 es
in vec2 pos;
in float rad;
in vec4 col;
uniform vec2 view;
uniform vec3 cam;
uniform float dpr;
out vec4 vCol;
out float vR;
void main() {
  float r = max(rad * min(cam.x, 1.0), 0.5);
  vec2 c = (pos * cam.x + cam.yz) / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  gl_PointSize = max(2.0 * r * dpr, 1.0);
  vR = r * dpr; vCol = col;
}`
const POINT_FS = `#version 300 es
precision mediump float;
in vec4 vCol;
in float vR;
out vec4 o;
void main() {
  if (vR <= 1.0) { o = vCol; return; }
  float d = length(gl_PointCoord - 0.5) * 2.0 * vR;
  float a = clamp(vR + 0.5 - d, 0.0, 1.0);
  if (a <= 0.0) discard;
  o = vec4(vCol.rgb, vCol.a * a);
}`
const LINE2_VS = `#version 300 es
in uvec2 ends;
uniform highp sampler2D posTex;
uniform highp usampler2D colTex;
uniform vec2 view;
uniform vec3 cam;
uniform float alpha;
uniform float maxLen;
uniform float minLen;
out vec4 vCol;
vec2 at(uint i) { return texelFetch(posTex, ivec2(int(i % 2048u), int(i / 2048u)), 0).xy; }
vec4 colOf(uint i) { return vec4(texelFetch(colTex, ivec2(int(i % 2048u), int(i / 2048u)), 0)) / 255.0; }
void main() {
  vec2 a = at(ends.x) * cam.x + cam.yz;
  vec2 b = at(ends.y) * cam.x + cam.yz;
  float len = length(b - a);
  uint me = gl_VertexID == 0 ? ends.x : ends.y;
  vec2 s = gl_VertexID == 0 ? a : b;
  // An edge long on screen fades out (cosmos.gl's rule); past maxLen it draws nothing.
  float fade = (1.0 - smoothstep(maxLen * 0.5, maxLen, len)) * smoothstep(minLen * 0.5, minLen, len);
  if (fade <= 0.0) s = a;
  vec2 c = s / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vCol = vec4(colOf(me).rgb, alpha * fade);
}`
const LINE3_VS = `#version 300 es
uniform highp sampler2D posTex;
uniform highp usampler2D colTex;
uniform highp usampler2D edgeTex;
uniform vec2 view;
uniform vec3 cam;
uniform float alpha;
uniform float maxLen;
uniform float minLen;
out vec4 vCol;
ivec2 cell(uint i) { return ivec2(int(i % 2048u), int(i / 2048u)); }
void main() {
  uint e = uint(gl_VertexID) >> 1;
  uvec2 ends = texelFetch(edgeTex, cell(e), 0).xy;
  vec2 a = texelFetch(posTex, cell(ends.x), 0).xy * cam.x + cam.yz;
  vec2 b = texelFetch(posTex, cell(ends.y), 0).xy * cam.x + cam.yz;
  float len = length(b - a);
  bool second = (gl_VertexID & 1) == 1;
  vec2 s = second ? b : a;
  float fade = (1.0 - smoothstep(maxLen * 0.5, maxLen, len)) * smoothstep(minLen * 0.5, minLen, len);
  if (fade <= 0.0) s = a;
  vec2 c = s / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vCol = vec4(vec3(texelFetch(colTex, cell(second ? ends.y : ends.x), 0).rgb) / 255.0, alpha * fade);
}`
const QUAD_VS = `#version 300 es
in vec2 corner;
in uvec2 ends;
uniform highp sampler2D posTex;
uniform highp usampler2D colTex;
uniform vec2 view;
uniform vec3 cam;
uniform float width;
uniform float alpha;
out vec4 vCol;
vec2 at(uint i) { return texelFetch(posTex, ivec2(int(i % 2048u), int(i / 2048u)), 0).xy; }
vec4 colOf(uint i) { return vec4(texelFetch(colTex, ivec2(int(i % 2048u), int(i / 2048u)), 0)) / 255.0; }
void main() {
  vec2 a = at(ends.x) * cam.x + cam.yz;
  vec2 b = at(ends.y) * cam.x + cam.yz;
  vec2 d = b - a;
  float len = max(length(d), 1e-4);
  vec2 n = vec2(-d.y, d.x) / len;
  float t = corner.x * 0.5 + 0.5;
  vec2 s = mix(a, b, t) + n * corner.y * width * 0.5;
  vec2 c = s / view * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vCol = vec4(mix(colOf(ends.x), colOf(ends.y), t).rgb, alpha);
}`

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  return p
}

export type EdgeMode = 'none' | 'lines' | 'quads' | 'short' | 'short3'

export class GLGraph {
  gl: WebGL2RenderingContext
  n: number
  m: number
  private nodeProg: WebGLProgram
  private lineProg: WebGLProgram
  private quadProg: WebGLProgram
  private pointProg: WebGLProgram
  private line2Prog: WebGLProgram
  private line3Prog: WebGLProgram
  private emptyVao: WebGLVertexArrayObject
  private pointVao: WebGLVertexArrayObject
  private line2Vao: WebGLVertexArrayObject
  nodes: 'quads' | 'points' = 'quads'
  maxLen = 150
  minLen = 0
  private nodeVao: WebGLVertexArrayObject
  private lineVao: WebGLVertexArrayObject
  private quadVao: WebGLVertexArrayObject
  private posBuf: WebGLBuffer
  private posTex: WebGLTexture
  private texRows: number
  private texScratch: Float32Array
  private pixel = new Uint8Array(4)

  constructor(canvas: HTMLCanvasElement, g: Graph, pos: Float32Array, opts: { antialias?: boolean; tagEdges?: boolean } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: opts.antialias ?? true, alpha: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.n = g.n
    this.nodeProg = program(gl, NODE_VS, NODE_FS)
    this.lineProg = program(gl, LINE_VS, LINE_FS)
    this.quadProg = program(gl, QUAD_VS, LINE_FS)
    this.pointProg = program(gl, POINT_VS, POINT_FS)
    this.line2Prog = program(gl, LINE2_VS, LINE_FS)
    this.line3Prog = program(gl, LINE3_VS, LINE_FS)

    const rad = new Float32Array(g.n)
    const col = new Uint8Array(4 * g.n)
    for (let i = 0; i < g.n; i++) {
      rad[i] = radius(g, i)
      const c = colour(g, i)
      for (let k = 0; k < 4; k++) col[4 * i + k] = Math.round(c[k]! * 255)
    }
    // Links only, as the Graph opens (Show tags off), unless asked.
    const keep: number[] = []
    for (let e = 0; e < g.m; e++) if (opts.tagEdges || g.edgeKind[e] === 0) keep.push(e)
    this.m = keep.length
    const idx = new Uint32Array(2 * this.m)
    keep.forEach((e, j) => { idx[2 * j] = g.edges[2 * e]!; idx[2 * j + 1] = g.edges[2 * e + 1]! })

    const buffer = (data: AllowSharedBufferSource, target: number = gl.ARRAY_BUFFER, usage: number = gl.STATIC_DRAW) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(target, b)
      gl.bufferData(target, data, usage)
      return b
    }
    const corners = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]))
    this.posBuf = buffer(pos, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW)
    const radBuf = buffer(rad)
    const colBuf = buffer(col)
    const attr = (p: WebGLProgram, name: string, buf: WebGLBuffer, size: number, type: number, norm: boolean, divisor: number, integer = false) => {
      const loc = gl.getAttribLocation(p, name)
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.enableVertexAttribArray(loc)
      if (integer) gl.vertexAttribIPointer(loc, size, type, 0, 0)
      else gl.vertexAttribPointer(loc, size, type, norm, 0, 0)
      gl.vertexAttribDivisor(loc, divisor)
    }

    this.nodeVao = gl.createVertexArray()!
    gl.bindVertexArray(this.nodeVao)
    attr(this.nodeProg, 'corner', corners, 2, gl.FLOAT, false, 0)
    attr(this.nodeProg, 'pos', this.posBuf, 2, gl.FLOAT, false, 1)
    attr(this.nodeProg, 'rad', radBuf, 1, gl.FLOAT, false, 1)
    attr(this.nodeProg, 'col', colBuf, 4, gl.UNSIGNED_BYTE, true, 1)

    this.lineVao = gl.createVertexArray()!
    gl.bindVertexArray(this.lineVao)
    attr(this.lineProg, 'pos', this.posBuf, 2, gl.FLOAT, false, 0)
    attr(this.lineProg, 'col', colBuf, 4, gl.UNSIGNED_BYTE, true, 0)
    buffer(idx, gl.ELEMENT_ARRAY_BUFFER)

    this.quadVao = gl.createVertexArray()!
    gl.bindVertexArray(this.quadVao)
    attr(this.quadProg, 'corner', corners, 2, gl.FLOAT, false, 0)
    attr(this.quadProg, 'ends', buffer(idx), 2, gl.UNSIGNED_INT, false, 1, true)
    this.pointVao = gl.createVertexArray()!
    gl.bindVertexArray(this.pointVao)
    attr(this.pointProg, 'pos', this.posBuf, 2, gl.FLOAT, false, 0)
    attr(this.pointProg, 'rad', radBuf, 1, gl.FLOAT, false, 0)
    attr(this.pointProg, 'col', colBuf, 4, gl.UNSIGNED_BYTE, true, 0)

    this.line2Vao = gl.createVertexArray()!
    gl.bindVertexArray(this.line2Vao)
    attr(this.line2Prog, 'ends', buffer(idx), 2, gl.UNSIGNED_INT, false, 1, true)
    gl.bindVertexArray(null)

    this.texRows = Math.ceil(g.n / 2048)
    this.texScratch = new Float32Array(2048 * this.texRows * 2)
    this.posTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.posTex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, 2048, this.texRows)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
    const colTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, colTex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8UI, 2048, this.texRows)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
    const colPad = new Uint8Array(4 * 2048 * this.texRows)
    colPad.set(col)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, this.texRows, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, colPad)
    const edgeRows = Math.ceil(this.m / 2048)
    const edgeTex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, edgeTex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32UI, 2048, edgeRows)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
    const edgePad = new Uint32Array(2 * 2048 * edgeRows)
    edgePad.set(idx)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, edgeRows, gl.RG_INTEGER, gl.UNSIGNED_INT, edgePad)
    this.emptyVao = gl.createVertexArray()!
    this.upload(pos)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.viewport(0, 0, W * DPR, H * DPR)
  }

  /** New places from a layout step: the buffer the nodes and lines read, and the texture the quads read. */
  upload(pos: Float32Array): void {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos)
    this.texScratch.set(pos)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.posTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, this.texRows, gl.RG, gl.FLOAT, this.texScratch)
  }

  draw(cam: Camera, edges: EdgeMode, edgeWidth = 1, edgeAlpha = 0.35): void {
    const gl = this.gl
    gl.clearColor(0.98, 0.98, 0.97, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const camera = (p: WebGLProgram) => {
      gl.uniform2f(gl.getUniformLocation(p, 'view'), W, H)
      gl.uniform3f(gl.getUniformLocation(p, 'cam'), cam.k, cam.x, cam.y)
    }
    if (edges === 'none') {
      // Nodes alone.
    } else if (edges === 'lines') {
      gl.useProgram(this.lineProg)
      camera(this.lineProg)
      gl.uniform1f(gl.getUniformLocation(this.lineProg, 'alpha'), edgeAlpha)
      gl.bindVertexArray(this.lineVao)
      gl.drawElements(gl.LINES, 2 * this.m, gl.UNSIGNED_INT, 0)
    } else if (edges === 'quads') {
      gl.useProgram(this.quadProg)
      camera(this.quadProg)
      gl.uniform1f(gl.getUniformLocation(this.quadProg, 'alpha'), edgeAlpha)
      gl.uniform1f(gl.getUniformLocation(this.quadProg, 'width'), edgeWidth)
      gl.uniform1i(gl.getUniformLocation(this.quadProg, 'posTex'), 0)
      gl.uniform1i(gl.getUniformLocation(this.quadProg, 'colTex'), 1)
      gl.bindVertexArray(this.quadVao)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.m)
    } else if (edges === 'short') {
      gl.useProgram(this.line2Prog)
      camera(this.line2Prog)
      gl.uniform1f(gl.getUniformLocation(this.line2Prog, 'alpha'), edgeAlpha)
      gl.uniform1f(gl.getUniformLocation(this.line2Prog, 'maxLen'), this.maxLen)
      gl.uniform1f(gl.getUniformLocation(this.line2Prog, 'minLen'), this.minLen)
      gl.uniform1i(gl.getUniformLocation(this.line2Prog, 'posTex'), 0)
      gl.uniform1i(gl.getUniformLocation(this.line2Prog, 'colTex'), 1)
      gl.bindVertexArray(this.line2Vao)
      gl.drawArraysInstanced(gl.LINES, 0, 2, this.m)
    }
    if (edges === 'short3') {
      gl.useProgram(this.line3Prog)
      camera(this.line3Prog)
      gl.uniform1f(gl.getUniformLocation(this.line3Prog, 'alpha'), edgeAlpha)
      gl.uniform1f(gl.getUniformLocation(this.line3Prog, 'maxLen'), this.maxLen)
      gl.uniform1f(gl.getUniformLocation(this.line3Prog, 'minLen'), this.minLen)
      gl.uniform1i(gl.getUniformLocation(this.line3Prog, 'posTex'), 0)
      gl.uniform1i(gl.getUniformLocation(this.line3Prog, 'colTex'), 1)
      gl.uniform1i(gl.getUniformLocation(this.line3Prog, 'edgeTex'), 2)
      gl.bindVertexArray(this.emptyVao)
      gl.drawArrays(gl.LINES, 0, 2 * this.m)
    }
    if (this.nodes === 'points') {
      gl.useProgram(this.pointProg)
      camera(this.pointProg)
      gl.uniform1f(gl.getUniformLocation(this.pointProg, 'dpr'), DPR)
      gl.bindVertexArray(this.pointVao)
      gl.drawArrays(gl.POINTS, 0, this.n)
    } else {
      gl.useProgram(this.nodeProg)
      camera(this.nodeProg)
      gl.bindVertexArray(this.nodeVao)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n)
    }
    gl.bindVertexArray(null)
  }

  /** Wait for the GPU to finish what was sent: a one-pixel read can't return before it. */
  finish(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.pixel)
  }
}
