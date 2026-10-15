// Drawing the graph's scene on a canvas (docs/plans/graph-canvas.md).
//
// A frame paints in the order the SVG stacked its groups, so the picture is
// the one the stylesheet drew: the edges, then the edge veil; the nodes and
// their labels, then the node veil; then what the highlight raised, above
// both veils, in its fading colours. Edges draw in world space, with the
// camera as the context's transform and their widths in world units, as the
// zoom stylesheet set them; nodes and labels draw in screen space, where a
// label is set at its screen size. Discs of one fill, rings of one stroke
// and solid edges of one paint each go down as one path, and what is off
// screen is not drawn at all.

import {
  LABEL_ASCENT_EM,
  LABEL_GAP_EM,
  LABEL_LINE_EM,
  labelOpacity,
} from './graph-labels.js'
import { mixRgba, type ColorChannels, type GraphPaints } from './graph-paints.js'
import { screenMeasures, type GraphCamera, type GraphScene, type GraphViewport } from './graph-scene.js'

/**
 * A gradient edge's canvas gradient, kept between frames: made in world
 * space, it follows the camera for free, and only a tick or a colour
 * change (`invalidate`) remakes it.
 */
export class GradientCache {
  private grads: (CanvasGradient | null)[] = []
  private dirty = true

  invalidate(): void {
    this.dirty = true
  }

  /** The gradient of edge `e`, made by `make` when none is kept. */
  get(e: number, make: () => CanvasGradient): CanvasGradient {
    if (this.dirty) {
      this.grads = []
      this.dirty = false
    }
    let g = this.grads[e]
    if (!g) {
      g = make()
      this.grads[e] = g
    }
    return g
  }
}

export interface PaintTools {
  paints: GraphPaints
  channels: ColorChannels
  gradients: GradientCache
}

const TAU = Math.PI * 2
const NO_DASH: number[] = []

/** The dim a veil gives what is under it: the edge veil's and the node veil's. */
export const EDGE_VEIL = 0.7
export const NODE_VEIL = 0.5
/** Under a search, what isn't a match. */
const SEARCH_NODE_ALPHA = 0.18
const SEARCH_EDGE_ALPHA = 0.08
/** A tag edge's rest opacity. */
const DASHED_ALPHA = 0.8
/** A tag ring's width in body units, and under the pointer. */
const RING_WIDTH = 2.5
const RING_HOVER_WIDTH = 3
/** The focus ring's and a match's, in body units. */
const FOCUS_WIDTH = 4
const MATCH_WIDTH = 3

interface SolidBucket {
  stroke: string
  alpha: number
  dashed: boolean
  edges: number[]
}

interface DiscBucket {
  fill: string
  alpha: number
  nodes: number[]
}

interface RingBucket {
  stroke: string
  width: number
  alpha: number
  nodes: number[]
}

export function paintGraph(
  ctx: CanvasRenderingContext2D,
  scene: GraphScene,
  camera: GraphCamera,
  view: GraphViewport,
  tools: PaintTools,
): void {
  const { k, x: tx, y: ty } = camera
  const { width: W, height: H, dpr } = view
  const { paints, channels, gradients } = tools
  const m = screenMeasures(k, scene.nodeSize)
  const { s, px, labelScale } = m
  const unit = s / k
  const lineWidth = unit * scene.linkWidth
  const dash = 3 * unit
  const searching = scene.matches !== null
  const matches = scene.matches

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'

  // The visible world rect, for culling.
  const wx0 = -tx / k
  const wy0 = -ty / k
  const wx1 = (W - tx) / k
  const wy1 = (H - ty) / k

  const edgeAlpha = (e: number, lit: boolean): number =>
    searching ? SEARCH_EDGE_ALPHA : !lit && scene.dashed[e] !== 0 ? DASHED_ALPHA : 1
  const edgeOnScreen = (e: number): boolean => {
    const a = scene.source[e]!
    const b = scene.target[e]!
    const xa = scene.x[a]!
    const ya = scene.y[a]!
    const xb = scene.x[b]!
    const yb = scene.y[b]!
    const pad = lineWidth
    return !(
      Math.max(xa, xb) < wx0 - pad ||
      Math.min(xa, xb) > wx1 + pad ||
      Math.max(ya, yb) < wy0 - pad ||
      Math.min(ya, yb) > wy1 + pad
    )
  }
  const strokeEdge = (e: number): void => {
    const a = scene.source[e]!
    const b = scene.target[e]!
    ctx.moveTo(scene.x[a]!, scene.y[a]!)
    ctx.lineTo(scene.x[b]!, scene.y[b]!)
  }
  const worldSpace = (): void => {
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * tx, dpr * ty)
  }
  const screenSpace = (): void => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  const veil = (alpha: number): void => {
    ctx.fillStyle = paints.surface
    ctx.globalAlpha = alpha
    ctx.fillRect(0, 0, W, H)
  }

  // 1. The edges, batched by paint; a gradient edge on its own.
  worldSpace()
  ctx.lineWidth = lineWidth
  const solid = new Map<string, SolidBucket>()
  const gradient: number[] = []
  for (let e = 0; e < scene.edgeCount; e++) {
    if (scene.edgeHidden[e] !== 0 || scene.raisedEdges.has(e) || !edgeOnScreen(e)) continue
    const stroke = scene.stroke[e]!
    if (stroke === null) {
      gradient.push(e)
      continue
    }
    const alpha = edgeAlpha(e, false)
    const dashed = scene.dashed[e] !== 0
    const key = `${stroke}|${alpha}|${dashed ? 1 : 0}`
    let bucket = solid.get(key)
    if (!bucket) {
      bucket = { stroke, alpha, dashed, edges: [] }
      solid.set(key, bucket)
    }
    bucket.edges.push(e)
  }
  for (const bucket of solid.values()) {
    ctx.strokeStyle = bucket.stroke
    ctx.globalAlpha = bucket.alpha
    ctx.setLineDash(bucket.dashed ? [dash, dash] : NO_DASH)
    ctx.beginPath()
    for (const e of bucket.edges) strokeEdge(e)
    ctx.stroke()
  }
  for (const e of gradient) {
    ctx.strokeStyle = gradients.get(e, () => {
      const a = scene.source[e]!
      const b = scene.target[e]!
      const g = ctx.createLinearGradient(scene.x[a]!, scene.y[a]!, scene.x[b]!, scene.y[b]!)
      g.addColorStop(0, scene.stopA[e]!)
      g.addColorStop(1, scene.stopB[e]!)
      return g
    })
    ctx.globalAlpha = edgeAlpha(e, false)
    ctx.setLineDash(scene.dashed[e] !== 0 ? [dash, dash] : NO_DASH)
    ctx.beginPath()
    strokeEdge(e)
    ctx.stroke()
  }
  ctx.setLineDash(NO_DASH)

  // 2. The edge veil.
  screenSpace()
  if (scene.dim > 0) veil(EDGE_VEIL * scene.dim)

  // 3. The nodes, discs by fill and rings by stroke, then the labels.
  const discs = new Map<string, DiscBucket>()
  const rings = new Map<string, RingBucket>()
  const marks: number[] = []
  const labels: number[] = []
  const nodeAlpha = (i: number): number => (searching && !matches!.has(i) ? SEARCH_NODE_ALPHA : 1)
  const isMarked = (i: number): boolean => (searching && matches!.has(i)) || scene.focusedNode === i
  const markWidth = (i: number): number => (searching && matches!.has(i) ? MATCH_WIDTH : FOCUS_WIDTH) * s
  const labelAlphaOf = (i: number): number =>
    scene.alwaysLabels ? 1 : labelOpacity(k, scene.labelZoom[i]!, scene.fadeZoom)
  const onScreen = (i: number, sx: number, sy: number, sr: number, labelAlpha: number): boolean => {
    const halfW = Math.max(sr, (scene.width[i]! * labelScale) / 2)
    const bottom = sy + sr + (labelAlpha > 0 ? (LABEL_GAP_EM + scene.lines[i]!.length * LABEL_LINE_EM) * px : 0)
    return !(sx + halfW < 0 || sx - halfW > W || sy - sr > H || bottom < 0)
  }
  for (let i = 0; i < scene.count; i++) {
    if (scene.hidden[i] !== 0 || scene.raisedNodes.has(i)) continue
    const sx = scene.x[i]! * k + tx
    const sy = scene.y[i]! * k + ty
    const sr = scene.r[i]! * s
    const labelAlpha = labelAlphaOf(i)
    if (!onScreen(i, sx, sy, sr, labelAlpha)) continue
    const alpha = nodeAlpha(i)
    if (scene.tag[i] !== 0) {
      const marked = isMarked(i)
      const stroke = marked ? paints.accent : scene.fill[i]!
      const width = marked ? markWidth(i) : (scene.hoveredNode === i ? RING_HOVER_WIDTH : RING_WIDTH) * s
      const key = `${stroke}|${width}|${alpha}`
      let bucket = rings.get(key)
      if (!bucket) {
        bucket = { stroke, width, alpha, nodes: [] }
        rings.set(key, bucket)
      }
      bucket.nodes.push(i)
    } else {
      const fill = scene.fill[i]!
      const key = `${fill}|${alpha}`
      let bucket = discs.get(key)
      if (!bucket) {
        bucket = { fill, alpha, nodes: [] }
        discs.set(key, bucket)
      }
      bucket.nodes.push(i)
      if (isMarked(i)) marks.push(i)
    }
    if (labelAlpha > 0) labels.push(i)
  }
  const circle = (i: number): void => {
    const sx = scene.x[i]! * k + tx
    const sy = scene.y[i]! * k + ty
    const sr = scene.r[i]! * s
    ctx.moveTo(sx + sr, sy)
    ctx.arc(sx, sy, sr, 0, TAU)
  }
  for (const bucket of discs.values()) {
    ctx.fillStyle = bucket.fill
    ctx.globalAlpha = bucket.alpha
    ctx.beginPath()
    for (const i of bucket.nodes) circle(i)
    ctx.fill()
  }
  for (const bucket of rings.values()) {
    ctx.strokeStyle = bucket.stroke
    ctx.lineWidth = bucket.width
    ctx.globalAlpha = bucket.alpha
    ctx.beginPath()
    for (const i of bucket.nodes) circle(i)
    ctx.stroke()
  }
  for (const i of marks) {
    ctx.strokeStyle = paints.accent
    ctx.lineWidth = markWidth(i)
    ctx.globalAlpha = nodeAlpha(i)
    ctx.beginPath()
    circle(i)
    ctx.stroke()
  }
  const label = (i: number, color: string, alpha: number): void => {
    const bold = scene.tag[i] !== 0 || isMarked(i)
    ctx.font = `${bold ? paints.semibold : 'normal'} ${px}px ${paints.family}`
    ctx.fillStyle = color
    ctx.globalAlpha = alpha
    const sx = scene.x[i]! * k + tx
    const top = scene.y[i]! * k + ty + scene.r[i]! * s + (LABEL_GAP_EM + LABEL_ASCENT_EM) * px
    const lines = scene.lines[i]!
    for (let li = 0; li < lines.length; li++) {
      ctx.fillText(lines[li]!, sx, top + li * LABEL_LINE_EM * px)
    }
  }
  if (labels.length > 0) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (const i of labels) {
      label(i, isMarked(i) ? paints.accent : paints.inkMuted, nodeAlpha(i) * labelAlphaOf(i))
    }
  }

  // 4. The node veil.
  if (scene.dim > 0) veil(NODE_VEIL * scene.dim)

  // 5. What rose: its edges, then its nodes and their labels, each in the
  // colour its fade has reached.
  if (scene.raisedEdges.size > 0) {
    worldSpace()
    for (const [e, state] of scene.raisedEdges) {
      if (scene.edgeHidden[e] !== 0 || !edgeOnScreen(e)) continue
      const t = state.t
      const rest = scene.stroke[e]!
      if (rest !== null) {
        ctx.strokeStyle = mixRgba(channels.of(rest), channels.of(scene.strokeHi[e]!), t)
      } else {
        const a = scene.source[e]!
        const b = scene.target[e]!
        const g = ctx.createLinearGradient(scene.x[a]!, scene.y[a]!, scene.x[b]!, scene.y[b]!)
        g.addColorStop(0, mixRgba(channels.of(scene.stopA[e]!), channels.of(scene.stopAHi[e]!), t))
        g.addColorStop(1, mixRgba(channels.of(scene.stopB[e]!), channels.of(scene.stopBHi[e]!), t))
        ctx.strokeStyle = g
      }
      ctx.lineWidth = lineWidth * (1 + t)
      ctx.globalAlpha = edgeAlpha(e, state.lit)
      ctx.setLineDash(scene.dashed[e] !== 0 ? [dash, dash] : NO_DASH)
      ctx.beginPath()
      strokeEdge(e)
      ctx.stroke()
    }
    ctx.setLineDash(NO_DASH)
    screenSpace()
  }
  if (scene.raisedNodes.size > 0) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    for (const [i, state] of scene.raisedNodes) {
      if (scene.hidden[i] !== 0) continue
      const sx = scene.x[i]! * k + tx
      const sy = scene.y[i]! * k + ty
      const sr = scene.r[i]! * s
      const labelAlpha = labelAlphaOf(i)
      if (!onScreen(i, sx, sy, sr, labelAlpha)) continue
      const t = state.t
      const alpha = nodeAlpha(i)
      const marked = isMarked(i)
      ctx.globalAlpha = alpha
      ctx.beginPath()
      circle(i)
      if (scene.tag[i] !== 0) {
        // A marked ring rests in the accent, and lights in the tint.
        const rest = marked ? paints.accent : scene.fill[i]!
        ctx.strokeStyle = mixRgba(channels.of(rest), channels.of(scene.fillHi[i]!), t)
        ctx.lineWidth = marked ? markWidth(i) : (scene.hoveredNode === i ? RING_HOVER_WIDTH : RING_WIDTH) * s
        ctx.stroke()
      } else {
        ctx.fillStyle = mixRgba(channels.of(scene.fill[i]!), channels.of(scene.fillHi[i]!), t)
        ctx.fill()
        if (marked) {
          ctx.strokeStyle = paints.accent
          ctx.lineWidth = markWidth(i)
          ctx.stroke()
        }
      }
      if (labelAlpha > 0) {
        label(
          i,
          marked ? paints.accent : mixRgba(channels.of(paints.inkMuted), channels.of(scene.fillHi[i]!), t),
          alpha * labelAlpha,
        )
      }
    }
  }
  ctx.globalAlpha = 1
}
