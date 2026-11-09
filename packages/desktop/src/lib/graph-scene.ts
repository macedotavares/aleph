// The scene the graph's canvas draws (docs/plans/graph-canvas.md): the
// simulation's nodes and edges as parallel arrays in simulation order, their
// resolved colours, and the highlight, search, focus and visibility state.
// GraphView fills it and keeps it current; `paintGraph` (graph-canvas.ts)
// draws it, and `nodeAt` (graph-hit.ts) reads it for the pointer.

import { LABEL_GAP_EM, LABEL_LINE_EM, LABEL_REF_PX, labelScreenPx, nodeScreenScale } from './graph-labels.js'

export interface GraphCamera {
  k: number
  x: number
  y: number
}

export interface GraphViewport {
  width: number
  height: number
  dpr: number
}

/** A raised node or edge: above the veils, its colour fading between rest (0) and lit (1). */
export interface RaisedState {
  /** In the highlight now. Off, it fades back and goes under once the veils are gone. */
  lit: boolean
  /** The colour fade's progress, 0 rest to 1 lit. */
  t: number
}

export interface GraphScene {
  // Nodes.
  count: number
  /** World positions, copied from the simulation before each frame. */
  x: Float64Array
  y: Float64Array
  /** World radius. */
  r: Float64Array
  /** 1 for a tag node (a ring), 0 for a block (a disc). */
  tag: Uint8Array
  /** Hidden by a switch: not drawn, not hit. */
  hidden: Uint8Array
  /** The label's lines, wrapped at LABEL_REF_PX. */
  lines: string[][]
  /** The label's widest line at LABEL_REF_PX. */
  width: Float64Array
  /** The zoom from which the label has room; Infinity when it never does, or isn't placed. */
  labelZoom: Float64Array
  /** The label's place in the order of importance, 0 the most important. */
  rank: Int32Array
  /** A disc's fill or a ring's stroke at rest, resolved. */
  fill: string[]
  /** The same, lit: the tint, or the accent. The label takes it too. */
  fillHi: string[]

  // Edges.
  edgeCount: number
  source: Int32Array
  target: Int32Array
  /** 1 for a tag edge, drawn dashed. */
  dashed: Uint8Array
  /** Hidden by a switch. */
  edgeHidden: Uint8Array
  /** A solid edge's stroke at rest and lit; null for a gradient edge, whose stops follow. */
  stroke: (string | null)[]
  strokeHi: (string | null)[]
  stopA: string[]
  stopB: string[]
  stopAHi: string[]
  stopBHi: string[]

  // State.
  /** The veils' progress, 0 to 1. */
  dim: number
  /** What the highlight raised above the veils, by index. */
  raisedNodes: Map<number, RaisedState>
  raisedEdges: Map<number, RaisedState>
  /** The node under the pointer, or -1: a hovered tag ring thickens. */
  hoveredNode: number
  /** "Show in graph"'s node, or -1: a ring in the accent for a few seconds. */
  focusedNode: number
  /** The search's matches, or null while not searching. */
  matches: Set<number> | null
  /** "Always show labels". */
  alwaysLabels: boolean
  /** The tuning panel's values. */
  fadeZoom: number
  nodeSize: number
  linkWidth: number
}

export function createScene(count: number, edgeCount: number, fadeZoom: number): GraphScene {
  return {
    count,
    x: new Float64Array(count),
    y: new Float64Array(count),
    r: new Float64Array(count),
    tag: new Uint8Array(count),
    hidden: new Uint8Array(count),
    lines: Array.from({ length: count }, () => ['']),
    width: new Float64Array(count),
    labelZoom: new Float64Array(count).fill(Infinity),
    rank: Int32Array.from({ length: count }, (_, i) => i),
    fill: new Array<string>(count).fill(''),
    fillHi: new Array<string>(count).fill(''),
    edgeCount,
    source: new Int32Array(edgeCount),
    target: new Int32Array(edgeCount),
    dashed: new Uint8Array(edgeCount),
    edgeHidden: new Uint8Array(edgeCount),
    stroke: new Array<string | null>(edgeCount).fill(null),
    strokeHi: new Array<string | null>(edgeCount).fill(null),
    stopA: new Array<string>(edgeCount).fill(''),
    stopB: new Array<string>(edgeCount).fill(''),
    stopAHi: new Array<string>(edgeCount).fill(''),
    stopBHi: new Array<string>(edgeCount).fill(''),
    dim: 0,
    raisedNodes: new Map(),
    raisedEdges: new Map(),
    hoveredNode: -1,
    focusedNode: -1,
    matches: null,
    alwaysLabels: false,
    fadeZoom,
    nodeSize: 1,
    linkWidth: 1,
  }
}

/** The screen measures at a zoom: a node body's scale and a label's font size. */
export interface ScreenMeasures {
  /** Screen pixels per world unit of a node body (the semantic zoom times the size slider). */
  s: number
  /** A label's font size on screen. */
  px: number
  /** A label width measured at LABEL_REF_PX, to screen. */
  labelScale: number
}

export function screenMeasures(k: number, nodeSize: number): ScreenMeasures {
  const px = labelScreenPx(k)
  return { s: nodeScreenScale(k) * nodeSize, px, labelScale: px / LABEL_REF_PX }
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** A label's box on screen, under a node drawn at `sx`, `sy` with screen radius `sr`. */
export function labelBox(scene: GraphScene, i: number, sx: number, sy: number, sr: number, m: ScreenMeasures): Box {
  const width = scene.width[i]! * m.labelScale
  return {
    left: sx - width / 2,
    top: sy + sr + LABEL_GAP_EM * m.px,
    width,
    height: scene.lines[i]!.length * LABEL_LINE_EM * m.px,
  }
}
