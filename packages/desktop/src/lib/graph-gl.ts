// The graph's bulk on the GPU (docs/plans/ea14-the-graph-at-a-million.md,
// EA14c): the edges, the edge veil and the nodes, drawn with WebGL2 from the
// scene, in the order the canvas painted them. The canvas above it
// (graph-canvas.ts) keeps what is few: the labels, the node veil and what the
// highlight raised.
//
// The picture is the canvas's. Each edge is a quad and each node a square,
// and the fragment shader draws a line, a disc, a ring or a dash by its
// distance in device pixels, so their edges are as soft as the canvas's at
// every zoom. Colours go out premultiplied, as the canvas composites. A path
// the canvas stroked whole never blended with itself: solid edges of one
// paint under an alpha below 1 (a tag edge at rest, every edge a search
// fades) are drawn as their coverage into a texture that keeps the most of
// each pixel, then laid down once in their colour. Edges draw in the canvas's
// bucket order: the solid ones by paint, in the order a paint first appears,
// then the gradient ones by index.
//
// The places live in a texture the shaders read by node index, written again
// at each tick; the colours, radii and edges at a build or a change of
// colours; what a switch hides, a search matches or the highlight raised in
// one flag per node and edge, written when it changes.

import type { ColorChannels, GraphPaints, Rgba } from './graph-paints.js'
import { screenMeasures, type GraphCamera, type GraphScene, type GraphViewport } from './graph-scene.js'

/** The dim a veil gives what is under it: the edge veil's and the node veil's. */
export const EDGE_VEIL = 0.7
export const NODE_VEIL = 0.5
/** Under a search, what isn't a match. */
export const SEARCH_NODE_ALPHA = 0.18
export const SEARCH_EDGE_ALPHA = 0.08
/** A tag edge's rest opacity. */
export const DASHED_ALPHA = 0.8
/** A tag ring's width in body units, and under the pointer. */
export const RING_WIDTH = 2.5
export const RING_HOVER_WIDTH = 3
/** The focus ring's and a match's, in body units. */
export const FOCUS_WIDTH = 4
export const MATCH_WIDTH = 3

/** An edge at rest: its opacity, whatever its paint. */
export function edgeAlpha(scene: GraphScene, e: number, lit: boolean): number {
  return scene.matches !== null ? SEARCH_EDGE_ALPHA : !lit && scene.dashed[e] !== 0 ? DASHED_ALPHA : 1
}

/** A run of edges drawn together: solid ones of one paint, or the gradient ones. */
export interface EdgeGroup {
  /** The paint, or null for the gradient edges. */
  stroke: string | null
  dashed: boolean
  /** Into `order`. */
  start: number
  count: number
}

/**
 * The edges in the canvas's bucket order: solid edges grouped by paint and
 * dash, the groups in the order each first appears by index, then every
 * gradient edge by index.
 */
export function edgeOrder(scene: GraphScene): { order: Int32Array; groups: EdgeGroup[] } {
  const buckets = new Map<string, number[]>()
  const keys: { key: string; stroke: string; dashed: boolean }[] = []
  const gradient: number[] = []
  for (let e = 0; e < scene.edgeCount; e++) {
    const stroke = scene.stroke[e]!
    if (stroke === null) {
      gradient.push(e)
      continue
    }
    const dashed = scene.dashed[e] !== 0
    const key = `${stroke}|${dashed ? 1 : 0}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = []
      buckets.set(key, bucket)
      keys.push({ key, stroke, dashed })
    }
    bucket.push(e)
  }
  const order = new Int32Array(scene.edgeCount)
  const groups: EdgeGroup[] = []
  let at = 0
  for (const { key, stroke, dashed } of keys) {
    const bucket = buckets.get(key)!
    groups.push({ stroke, dashed, start: at, count: bucket.length })
    for (const e of bucket) order[at++] = e
  }
  if (gradient.length > 0) {
    groups.push({ stroke: null, dashed: false, start: at, count: gradient.length })
    for (const e of gradient) order[at++] = e
  }
  return { order, groups }
}

// A number as GLSL writes a float.
const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n))

// A node's flags.
const HIDDEN = 1
const RAISED = 2
const MATCH = 4

const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uPos;
uniform vec2 uView;
uniform vec3 uCam;
uniform float uDpr;
vec2 placeOf(uint i) { return texelFetch(uPos, ivec2(int(i & 2047u), int(i >> 11u)), 0).xy; }
vec2 deviceOf(vec2 world) { return (world * uCam.x + uCam.yz) * uDpr; }
vec4 clipOf(vec2 device) {
  vec2 c = device / (uView * uDpr) * 2.0 - 1.0;
  return vec4(c.x, -c.y, 0.0, 1.0);
}
const vec4 AWAY = vec4(2.0, 2.0, 2.0, 1.0);
`

const EDGE_VS = `${COMMON}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in uvec2 aEnds;
layout(location = 2) in vec4 aColA;
layout(location = 3) in vec4 aColB;
layout(location = 4) in uint aDashed;
layout(location = 5) in uint aSkip;
uniform float uWidth;
uniform float uSearching;
out vec4 vColA;
out vec4 vColB;
out float vAlong;
out float vAcross;
out float vLen;
out float vAlpha;
flat out uint vDashed;
void main() {
  if (aSkip != 0u) { gl_Position = AWAY; return; }
  vec2 a = deviceOf(placeOf(aEnds.x));
  vec2 b = deviceOf(placeOf(aEnds.y));
  vec2 d = b - a;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float reach = max(uWidth * uDpr, 1.0) * 0.5 + 1.0;
  float along = aCorner.x < 0.0 ? -1.0 : len + 1.0;
  float across = aCorner.y * reach;
  gl_Position = clipOf(a + dir * along + nrm * across);
  vColA = aColA;
  vColB = aColB;
  vAlong = along;
  vAcross = across;
  vLen = len;
  vDashed = aDashed;
  vAlpha = uSearching > 0.5 ? ${f(SEARCH_EDGE_ALPHA)} : aDashed != 0u ? ${f(DASHED_ALPHA)} : 1.0;
}`

const EDGE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec4 vColA;
in vec4 vColB;
in float vAlong;
in float vAcross;
in float vLen;
in float vAlpha;
flat in uint vDashed;
uniform float uWidth;
uniform float uDash;
uniform float uDpr;
uniform float uCoverOnly;
out vec4 o;
void main() {
  float w = uWidth * uDpr;
  float cover = clamp(max(w, 1.0) * 0.5 + 0.5 - abs(vAcross), 0.0, 1.0) * min(w, 1.0);
  cover *= clamp(min(vAlong, vLen - vAlong) + 0.5, 0.0, 1.0);
  if (vDashed != 0u) {
    // On for a dash, off for a dash, from the source end: the canvas's
    // dash pattern starts again at each edge's first point.
    float dash = uDash * uDpr;
    float mid = dash * 0.5;
    float d = abs(mod(vAlong, 2.0 * dash) - mid);
    d = min(d, 2.0 * dash - d);
    cover *= clamp(mid + 0.5 - d, 0.0, 1.0);
  }
  if (cover <= 0.0) discard;
  if (uCoverOnly > 0.5) { o = vec4(cover); return; }
  vec4 c = mix(vColA, vColB, clamp(vAlong / max(vLen, 1e-4), 0.0, 1.0));
  float a = c.a * vAlpha * cover;
  o = vec4(c.rgb * a, a);
}`

const NODE_VS = `${COMMON}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in float aRadius;
layout(location = 2) in vec4 aCol;
layout(location = 3) in uint aTag;
layout(location = 4) in uint aFlags;
uniform int uMode;
uniform int uHovered;
uniform int uFocused;
uniform float uSearching;
uniform float uS;
uniform vec4 uAccent;
out vec2 vOff;
out float vR;
out float vW;
out vec4 vCol;
out float vAlpha;
flat out int vRing;
void main() {
  int i = gl_InstanceID;
  bool tag = aTag != 0u;
  bool searching = uSearching > 0.5;
  bool match = (aFlags & ${MATCH}u) != 0u;
  bool marked = (searching && match) || i == uFocused;
  float markWidth = (searching && match ? ${f(MATCH_WIDTH)} : ${f(FOCUS_WIDTH)}) * uS;
  bool draws;
  float width = 0.0;
  vec4 col = aCol;
  if (uMode == 0) {
    draws = !tag;
  } else if (uMode == 1) {
    draws = tag;
    col = marked ? uAccent : aCol;
    width = marked ? markWidth : (i == uHovered ? ${f(RING_HOVER_WIDTH)} : ${f(RING_WIDTH)}) * uS;
  } else {
    draws = !tag && marked;
    col = uAccent;
    width = markWidth;
  }
  if (!draws || (aFlags & ${HIDDEN | RAISED}u) != 0u) { gl_Position = AWAY; return; }
  float r = aRadius * uS * uDpr;
  float w = width * uDpr;
  float reach = r + (uMode == 0 ? 0.0 : max(w, 1.0) * 0.5) + 1.0;
  vec2 off = aCorner * reach;
  gl_Position = clipOf(deviceOf(placeOf(uint(i))) + off);
  vOff = off;
  vR = r;
  vW = w;
  vCol = col;
  vAlpha = searching && !match ? ${f(SEARCH_NODE_ALPHA)} : 1.0;
  vRing = uMode == 0 ? 0 : 1;
}`

const NODE_FS = `#version 300 es
precision highp float;
in vec2 vOff;
in float vR;
in float vW;
in vec4 vCol;
in float vAlpha;
flat in int vRing;
out vec4 o;
void main() {
  float d = length(vOff);
  float cover = vRing == 1
    ? clamp(max(vW, 1.0) * 0.5 + 0.5 - abs(d - vR), 0.0, 1.0) * min(vW, 1.0)
    : clamp(vR + 0.5 - d, 0.0, 1.0);
  if (cover <= 0.0) discard;
  float a = vCol.a * vAlpha * cover;
  o = vec4(vCol.rgb * a, a);
}`

// A whole-screen triangle: a veil, or a group's coverage laid down in its colour.
const SCREEN_VS = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`

const SCREEN_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
uniform float uFromCover;
uniform highp sampler2D uCover;
out vec4 o;
void main() {
  float cover = uFromCover > 0.5 ? texelFetch(uCover, ivec2(gl_FragCoord.xy), 0).r : 1.0;
  float a = uColor.a * cover;
  o = vec4(uColor.rgb * a, a);
}`

type Program = { program: WebGLProgram; uniforms: Map<string, WebGLUniformLocation | null> }

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
  const program = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`graph shader: ${gl.getShaderInfoLog(shader) ?? ''}`)
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`graph program: ${gl.getProgramInfoLog(program) ?? ''}`)
  }
  return { program, uniforms: new Map() }
}

function uniform(gl: WebGL2RenderingContext, p: Program, name: string): WebGLUniformLocation | null {
  let at = p.uniforms.get(name)
  if (at === undefined) {
    at = gl.getUniformLocation(p.program, name)
    p.uniforms.set(name, at)
  }
  return at
}

const TEX_WIDTH = 2048
// Per edge in the instance buffer: its ends (2 × u32), its two colours
// (2 × 4 × u8) and its dash (u32).
const EDGE_STRIDE = 20

/** The scene's bulk, drawn on a WebGL2 canvas. One per build of the scene. */
export class GraphLayer {
  private gl: WebGL2RenderingContext
  private scene: GraphScene
  private channels: ColorChannels
  // GPU state, made again after a lost context.
  private edgeProgram!: Program
  private nodeProgram!: Program
  private screenProgram!: Program
  private corners!: WebGLBuffer
  private edgeData!: WebGLBuffer
  private edgeSkipBuffer!: WebGLBuffer
  private edgeVao!: WebGLVertexArrayObject
  private nodeRadius!: WebGLBuffer
  private nodeColor!: WebGLBuffer
  private nodeTag!: WebGLBuffer
  private nodeFlagBuffer!: WebGLBuffer
  private nodeVao!: WebGLVertexArrayObject
  private emptyVao!: WebGLVertexArrayObject
  private places!: WebGLTexture
  private cover!: WebGLTexture
  private coverFrame!: WebGLFramebuffer
  private coverW = 0
  private coverH = 0
  // CPU copies.
  private readonly rows: number
  private readonly placeData: Float32Array
  private order: Int32Array = new Int32Array(0)
  private slotOfEdge: Int32Array
  private groups: EdgeGroup[] = []
  private readonly edgeSkip: Uint8Array
  private readonly nodeFlags: Uint8Array
  private flaggedNodes = new Set<number>()
  private flaggedEdges = new Set<number>()
  private matches: Set<number> | null = null
  // What is due before the next draw.
  private placesDue = true
  private paintsDue = true
  private flagsDue = true
  private lost = false

  constructor(canvas: HTMLCanvasElement, scene: GraphScene, channels: ColorChannels) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    })
    if (!gl) throw new Error('the graph needs WebGL2')
    this.gl = gl
    this.scene = scene
    this.channels = channels
    this.rows = Math.max(1, Math.ceil(scene.count / TEX_WIDTH))
    this.placeData = new Float32Array(TEX_WIDTH * this.rows * 2)
    this.slotOfEdge = new Int32Array(scene.edgeCount)
    this.edgeSkip = new Uint8Array(scene.edgeCount)
    this.nodeFlags = new Uint8Array(scene.count)
    this.makeResources()
  }

  /** After a lost context comes back: everything again. */
  restore(): void {
    this.lost = false
    this.makeResources()
  }

  /** The context went: nothing draws until `restore`. */
  loseContext(): void {
    this.lost = true
  }

  private makeResources(): void {
    const gl = this.gl
    this.edgeProgram = compile(gl, EDGE_VS, EDGE_FS)
    this.nodeProgram = compile(gl, NODE_VS, NODE_FS)
    this.screenProgram = compile(gl, SCREEN_VS, SCREEN_FS)
    this.corners = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

    this.edgeData = gl.createBuffer()!
    this.edgeSkipBuffer = gl.createBuffer()!
    this.edgeVao = gl.createVertexArray()!
    gl.bindVertexArray(this.edgeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    for (const at of [1, 2, 3, 4, 5]) {
      gl.enableVertexAttribArray(at)
      gl.vertexAttribDivisor(at, 1)
    }

    this.nodeRadius = gl.createBuffer()!
    this.nodeColor = gl.createBuffer()!
    this.nodeTag = gl.createBuffer()!
    this.nodeFlagBuffer = gl.createBuffer()!
    this.nodeVao = gl.createVertexArray()!
    gl.bindVertexArray(this.nodeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const perNode = (at: number, buffer: WebGLBuffer, size: number, type: number, normalized: boolean, integer: boolean) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.enableVertexAttribArray(at)
      if (integer) gl.vertexAttribIPointer(at, size, type, 0, 0)
      else gl.vertexAttribPointer(at, size, type, normalized, 0, 0)
      gl.vertexAttribDivisor(at, 1)
    }
    perNode(1, this.nodeRadius, 1, gl.FLOAT, false, false)
    perNode(2, this.nodeColor, 4, gl.UNSIGNED_BYTE, true, false)
    perNode(3, this.nodeTag, 1, gl.UNSIGNED_BYTE, false, true)
    perNode(4, this.nodeFlagBuffer, 1, gl.UNSIGNED_BYTE, false, true)
    this.emptyVao = gl.createVertexArray()!
    gl.bindVertexArray(null)

    this.places = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.places)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, TEX_WIDTH, this.rows)
    this.nearest()

    this.cover = gl.createTexture()!
    this.coverFrame = gl.createFramebuffer()!
    this.coverW = 0
    this.coverH = 0

    // The node buffers' sizes, and the radii and tags, which a build fixes.
    const scene = this.scene
    const radii = new Float32Array(scene.count)
    for (let i = 0; i < scene.count; i++) radii[i] = scene.r[i]!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeRadius)
    gl.bufferData(gl.ARRAY_BUFFER, radii, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeTag)
    gl.bufferData(gl.ARRAY_BUFFER, scene.tag, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeColor)
    gl.bufferData(gl.ARRAY_BUFFER, scene.count * 4, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeFlagBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, scene.count, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeData)
    gl.bufferData(gl.ARRAY_BUFFER, Math.max(1, scene.edgeCount) * EDGE_STRIDE, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeSkipBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, Math.max(1, scene.edgeCount), gl.DYNAMIC_DRAW)

    this.placesDue = true
    this.paintsDue = true
    this.flagsDue = true
  }

  private nearest(): void {
    const gl = this.gl
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  /** The places moved: a tick. */
  placesChanged(): void {
    this.placesDue = true
  }

  /** The colours changed: a build, a theme, a tag's colour. */
  paintsChanged(): void {
    this.paintsDue = true
  }

  /** What the switches show changed. */
  visibilityChanged(): void {
    this.flagsDue = true
  }

  private rgba(css: string): Rgba {
    return this.channels.of(css)
  }

  private writePlaces(): void {
    const { scene, placeData, gl } = this
    for (let i = 0; i < scene.count; i++) {
      placeData[2 * i] = scene.x[i]!
      placeData[2 * i + 1] = scene.y[i]!
    }
    gl.bindTexture(gl.TEXTURE_2D, this.places)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_WIDTH, this.rows, gl.RG, gl.FLOAT, placeData)
  }

  private writePaints(): void {
    const { scene, gl } = this
    const colors = new Uint8Array(scene.count * 4)
    const put = (out: Uint8Array, at: number, c: Rgba) => {
      out[at] = c[0]
      out[at + 1] = c[1]
      out[at + 2] = c[2]
      out[at + 3] = Math.round(c[3] * 255)
    }
    for (let i = 0; i < scene.count; i++) put(colors, 4 * i, this.rgba(scene.fill[i]!))
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeColor)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, colors)

    const { order, groups } = edgeOrder(scene)
    this.order = order
    this.groups = groups
    const data = new ArrayBuffer(Math.max(1, scene.edgeCount) * EDGE_STRIDE)
    const words = new Uint32Array(data)
    const bytes = new Uint8Array(data)
    for (let slot = 0; slot < order.length; slot++) {
      const e = order[slot]!
      this.slotOfEdge[e] = slot
      const at = slot * EDGE_STRIDE
      words[at / 4] = scene.source[e]!
      words[at / 4 + 1] = scene.target[e]!
      const solid = scene.stroke[e]!
      put(bytes, at + 8, this.rgba(solid ?? scene.stopA[e]!))
      put(bytes, at + 12, this.rgba(solid ?? scene.stopB[e]!))
      words[at / 4 + 4] = scene.dashed[e]!
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeData)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, bytes)
    // The order moved every edge's slot.
    this.flagsDue = true
  }

  /** Every flag from the scene: at a build, a switch, a new order. */
  private writeAllFlags(): void {
    const { scene } = this
    const nodeFlags = this.nodeFlags
    for (let i = 0; i < scene.count; i++) nodeFlags[i] = scene.hidden[i] !== 0 ? HIDDEN : 0
    const matches = scene.matches
    if (matches) for (const i of matches) nodeFlags[i]! |= MATCH
    for (const i of scene.raisedNodes.keys()) nodeFlags[i]! |= RAISED
    for (let e = 0; e < scene.edgeCount; e++) this.edgeSkip[this.slotOfEdge[e]!] = scene.edgeHidden[e]!
    for (const e of scene.raisedEdges.keys()) this.edgeSkip[this.slotOfEdge[e]!] = 1
    this.flaggedNodes = new Set(scene.raisedNodes.keys())
    this.flaggedEdges = new Set(scene.raisedEdges.keys())
    this.matches = matches
    this.uploadFlags()
  }

  private uploadFlags(): void {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nodeFlagBuffer)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.nodeFlags)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeSkipBuffer)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.edgeSkip)
  }

  /**
   * What the highlight raised, or a search matched, since the last frame:
   * the raised go to the canvas above, so they leave the bulk.
   */
  private followRaised(): void {
    const { scene } = this
    let changed = false
    if (scene.matches !== this.matches) {
      for (let i = 0; i < scene.count; i++) this.nodeFlags[i]! &= ~MATCH
      if (scene.matches) for (const i of scene.matches) this.nodeFlags[i]! |= MATCH
      this.matches = scene.matches
      changed = true
    }
    for (const i of this.flaggedNodes) {
      if (scene.raisedNodes.has(i)) continue
      this.nodeFlags[i]! &= ~RAISED
      this.flaggedNodes.delete(i)
      changed = true
    }
    for (const i of scene.raisedNodes.keys()) {
      if (this.flaggedNodes.has(i)) continue
      this.nodeFlags[i]! |= RAISED
      this.flaggedNodes.add(i)
      changed = true
    }
    for (const e of this.flaggedEdges) {
      if (scene.raisedEdges.has(e)) continue
      this.edgeSkip[this.slotOfEdge[e]!] = scene.edgeHidden[e]!
      this.flaggedEdges.delete(e)
      changed = true
    }
    for (const e of scene.raisedEdges.keys()) {
      if (this.flaggedEdges.has(e)) continue
      this.edgeSkip[this.slotOfEdge[e]!] = 1
      this.flaggedEdges.add(e)
      changed = true
    }
    if (changed) this.uploadFlags()
  }

  /** The texture a group's coverage gathers in, the canvas's size. */
  private coverTarget(width: number, height: number): void {
    const gl = this.gl
    if (width === this.coverW && height === this.coverH) return
    gl.deleteTexture(this.cover)
    this.cover = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.cover)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, width, height)
    this.nearest()
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.coverFrame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cover, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.coverW = width
    this.coverH = height
  }

  draw(camera: GraphCamera, view: GraphViewport, paints: GraphPaints): void {
    const { gl, scene } = this
    if (this.lost || gl.isContextLost()) return
    const canvas = gl.canvas as HTMLCanvasElement
    const width = Math.round(view.width * view.dpr)
    const height = Math.round(view.height * view.dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    // Sized before anything samples it, a veil included.
    this.coverTarget(width, height)
    if (this.placesDue) {
      this.placesDue = false
      this.writePlaces()
    }
    if (this.paintsDue) {
      this.paintsDue = false
      this.writePaints()
    }
    if (this.flagsDue) {
      this.flagsDue = false
      this.writeAllFlags()
    } else {
      this.followRaised()
    }

    const m = screenMeasures(camera.k, scene.nodeSize)
    const searching = scene.matches !== null
    gl.viewport(0, 0, width, height)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.places)

    // 1. The edges, run by run: solid groups at full opacity together, a
    // group under it through its coverage, the gradient ones as they come.
    const ep = this.edgeProgram
    gl.useProgram(ep.program)
    this.cameraUniforms(ep, camera, view)
    gl.uniform1f(uniform(gl, ep, 'uWidth'), m.s * scene.linkWidth)
    gl.uniform1f(uniform(gl, ep, 'uDash'), 3 * m.s)
    gl.uniform1f(uniform(gl, ep, 'uSearching'), searching ? 1 : 0)
    gl.uniform1f(uniform(gl, ep, 'uCoverOnly'), 0)
    gl.bindVertexArray(this.edgeVao)
    let runStart = -1
    let runCount = 0
    const flush = () => {
      if (runCount > 0) this.drawEdges(runStart, runCount)
      runStart = -1
      runCount = 0
    }
    for (const group of this.groups) {
      const alpha = group.stroke === null ? 1 : searching ? SEARCH_EDGE_ALPHA : group.dashed ? DASHED_ALPHA : 1
      if (group.stroke === null || alpha >= 1) {
        if (runStart === -1) runStart = group.start
        runCount += group.count
        continue
      }
      flush()
      this.drawEdgeGroupOnce(group, alpha, width, height)
      gl.useProgram(ep.program)
      gl.bindVertexArray(this.edgeVao)
    }
    flush()

    // 2. The edge veil.
    if (scene.dim > 0) this.veil(this.rgba(paints.surface), EDGE_VEIL * scene.dim)

    // 3. The nodes: discs, then rings, then the marks on discs.
    const np = this.nodeProgram
    gl.useProgram(np.program)
    this.cameraUniforms(np, camera, view)
    gl.uniform1f(uniform(gl, np, 'uS'), m.s)
    gl.uniform1f(uniform(gl, np, 'uSearching'), searching ? 1 : 0)
    gl.uniform1i(uniform(gl, np, 'uHovered'), scene.hoveredNode)
    gl.uniform1i(uniform(gl, np, 'uFocused'), scene.focusedNode)
    const accent = this.rgba(paints.accent)
    gl.uniform4f(uniform(gl, np, 'uAccent'), accent[0] / 255, accent[1] / 255, accent[2] / 255, accent[3])
    gl.bindVertexArray(this.nodeVao)
    for (const mode of [0, 1, 2]) {
      gl.uniform1i(uniform(gl, np, 'uMode'), mode)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.count)
    }
    gl.bindVertexArray(null)
  }

  private cameraUniforms(p: Program, camera: GraphCamera, view: GraphViewport): void {
    const gl = this.gl
    gl.uniform1i(uniform(gl, p, 'uPos'), 0)
    gl.uniform2f(uniform(gl, p, 'uView'), view.width, view.height)
    gl.uniform3f(uniform(gl, p, 'uCam'), camera.k, camera.x, camera.y)
    gl.uniform1f(uniform(gl, p, 'uDpr'), view.dpr)
  }

  /** Edges in `order` from `start`: their instance attributes pointed at that slot. */
  private drawEdges(start: number, count: number): void {
    const gl = this.gl
    const base = start * EDGE_STRIDE
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeData)
    gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_INT, EDGE_STRIDE, base)
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, EDGE_STRIDE, base + 8)
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, EDGE_STRIDE, base + 12)
    gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, EDGE_STRIDE, base + 16)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeSkipBuffer)
    gl.vertexAttribIPointer(5, 1, gl.UNSIGNED_BYTE, 1, start)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
  }

  /**
   * A solid group under an alpha below 1, as the canvas stroked it, one path:
   * its coverage gathered at the most each pixel gets, then laid down once.
   */
  private drawEdgeGroupOnce(group: EdgeGroup, alpha: number, width: number, height: number): void {
    const gl = this.gl
    this.coverTarget(width, height)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.coverFrame)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.blendEquation(gl.MAX)
    gl.uniform1f(uniform(gl, this.edgeProgram, 'uCoverOnly'), 1)
    this.drawEdges(group.start, group.count)
    gl.uniform1f(uniform(gl, this.edgeProgram, 'uCoverOnly'), 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.blendEquation(gl.FUNC_ADD)
    const c = this.rgba(group.stroke!)
    this.screen(c, c[3] * alpha, true)
  }

  private veil(color: Rgba, alpha: number): void {
    this.screen(color, alpha, false)
  }

  private screen(color: Rgba, alpha: number, fromCover: boolean): void {
    const gl = this.gl
    const sp = this.screenProgram
    gl.useProgram(sp.program)
    gl.uniform4f(uniform(gl, sp, 'uColor'), color[0] / 255, color[1] / 255, color[2] / 255, alpha)
    gl.uniform1f(uniform(gl, sp, 'uFromCover'), fromCover ? 1 : 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.cover)
    gl.uniform1i(uniform(gl, sp, 'uCover'), 1)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindVertexArray(this.emptyVao)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Lets go of the GPU's copies: the build ended. */
  dispose(): void {
    const gl = this.gl
    if (gl.isContextLost()) return
    for (const b of [this.corners, this.edgeData, this.edgeSkipBuffer, this.nodeRadius, this.nodeColor, this.nodeTag, this.nodeFlagBuffer]) {
      gl.deleteBuffer(b)
    }
    for (const v of [this.edgeVao, this.nodeVao, this.emptyVao]) gl.deleteVertexArray(v)
    gl.deleteTexture(this.places)
    gl.deleteTexture(this.cover)
    gl.deleteFramebuffer(this.coverFrame)
    for (const p of [this.edgeProgram, this.nodeProgram, this.screenProgram]) gl.deleteProgram(p.program)
  }
}
