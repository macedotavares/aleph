import { describe, expect, it } from 'vitest'
import { GradientCache, paintGraph, EDGE_VEIL, NODE_VEIL, type PaintTools } from './graph-canvas.js'
import { LABEL_ASCENT_EM, LABEL_GAP_EM, nodeScreenScale } from './graph-labels.js'
import { ColorChannels, type GraphPaints } from './graph-paints.js'
import { createScene, type GraphScene } from './graph-scene.js'

// A context that records what is drawn: each path as the paint it goes
// down with and the calls that shape it.
interface Call {
  op: string
  args: unknown[]
}
class Recorder {
  calls: Call[] = []
  fillStyle: unknown = ''
  strokeStyle: unknown = ''
  lineWidth = 1
  globalAlpha = 1
  font = ''
  textAlign = ''
  textBaseline = ''
  lineCap = ''
  lineJoin = ''
  private record(op: string, ...args: unknown[]) {
    this.calls.push({ op, args })
  }
  setTransform(...a: unknown[]) { this.record('setTransform', ...a) }
  clearRect(...a: unknown[]) { this.record('clearRect', ...a) }
  setLineDash(a: number[]) { this.record('setLineDash', [...a]) }
  beginPath() { this.record('beginPath') }
  moveTo(x: number, y: number) { this.record('moveTo', x, y) }
  lineTo(x: number, y: number) { this.record('lineTo', x, y) }
  arc(...a: unknown[]) { this.record('arc', ...a) }
  stroke() { this.record('stroke', this.strokeStyle, this.lineWidth, this.globalAlpha) }
  fill() { this.record('fill', this.fillStyle, this.globalAlpha) }
  fillRect(...a: unknown[]) { this.record('fillRect', this.fillStyle, this.globalAlpha, ...a) }
  fillText(text: string, x: number, y: number) { this.record('fillText', text, x, y, this.fillStyle, this.globalAlpha, this.font) }
  createLinearGradient(...a: unknown[]) {
    this.record('createLinearGradient', ...a)
    const stops: [number, string][] = []
    const g = { stops, addColorStop: (o: number, c: string) => { stops.push([o, c]) } }
    return g as unknown as CanvasGradient
  }
}

const PAINTS: GraphPaints = {
  surface: 'rgb(255, 255, 255)',
  inkMuted: 'rgb(100, 100, 100)',
  inkFaint: 'rgb(150, 150, 150)',
  inkGhost: 'rgb(200, 200, 200)',
  ruleStrong: 'rgb(220, 220, 220)',
  accent: 'rgb(0, 0, 255)',
  tints: new Map(),
  family: 'sans-serif',
  semibold: '600',
  motionBase: 180,
  motionSlow: 280,
  ease: [0.16, 0.84, 0.28, 1],
}

function tools(): PaintTools {
  return { paints: PAINTS, channels: new ColorChannels(), gradients: new GradientCache() }
}

const GREY = 'rgb(100, 100, 100)'
const BLUE = 'rgb(0, 0, 200)'
const VIEW = { width: 400, height: 300, dpr: 1 }
const CAMERA = { k: 1, x: 0, y: 0 }
// A node body's scale on screen at zoom 1 (the semantic zoom).
const S = nodeScreenScale(1)

// Four nodes and four edges. Nodes 0-2 on screen, node 3 far off it.
// Edges: 0-1 grey, 1-2 grey, 0-2 a gradient, 2-3 dashed and off screen at one end.
function scene(): GraphScene {
  const s = createScene(4, 4, 0.6)
  s.x.set([50, 150, 250, 5000])
  s.y.set([100, 100, 100, 5000])
  s.r.set([6, 6, 6, 6])
  s.lines = [['Zero'], ['One', 'more'], ['Two'], ['Three']]
  s.width.set([30, 40, 30, 36])
  s.labelZoom.set([0, 0, Infinity, 0])
  s.fill = ['rgb(1, 1, 1)', 'rgb(1, 1, 1)', 'rgb(2, 2, 2)', 'rgb(1, 1, 1)']
  s.fillHi = ['rgb(9, 9, 9)', 'rgb(9, 9, 9)', 'rgb(9, 9, 9)', 'rgb(9, 9, 9)']
  s.source.set([0, 1, 0, 2])
  s.target.set([1, 2, 2, 3])
  s.dashed.set([0, 0, 0, 1])
  s.stroke = [GREY, GREY, null, GREY]
  s.strokeHi = [BLUE, BLUE, null, BLUE]
  s.stopA[2] = 'rgb(255, 0, 0)'
  s.stopB[2] = 'rgb(0, 128, 0)'
  s.stopAHi[2] = 'rgb(255, 0, 0)'
  s.stopBHi[2] = 'rgb(0, 255, 0)'
  return s
}

const ops = (r: Recorder, op: string) => r.calls.filter(c => c.op === op)

describe('paintGraph', () => {
  it('batches solid edges of one paint into one path and draws a gradient edge alone', () => {
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, tools())
    const strokes = ops(r, 'stroke')
    // One path for the two grey edges, one for the dashed one (its own
    // alpha), one for the gradient edge; no rings.
    expect(strokes).toHaveLength(3)
    expect(ops(r, 'createLinearGradient')).toHaveLength(1)
    const grey = strokes.find(c => c.args[0] === GREY && c.args[2] === 1)!
    expect(grey).toBeDefined()
    // The grey path holds two segments.
    const i = r.calls.indexOf(grey)
    const path = r.calls.slice(r.calls.slice(0, i).map(c => c.op).lastIndexOf('beginPath'), i)
    expect(path.filter(c => c.op === 'moveTo')).toHaveLength(2)
    // The dashed edge is at its own opacity.
    expect(strokes.some(c => c.args[0] === GREY && c.args[2] === 0.8)).toBe(true)
  })

  it('leaves an edge off screen out of the paths', () => {
    // The camera on node 3: edges 0-1, 1-2 and the gradient 0-2 are wholly
    // off screen; 2-3 reaches in from off screen and draws.
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), { k: 1, x: -4800, y: -4800 }, VIEW, tools())
    expect(ops(r, 'lineTo')).toHaveLength(1)
    expect(ops(r, 'createLinearGradient')).toHaveLength(0)
  })

  it('keeps a gradient between frames and remakes it when told', () => {
    const t = tools()
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, t)
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, t)
    expect(ops(r, 'createLinearGradient')).toHaveLength(1)
    t.gradients.invalidate()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, t)
    expect(ops(r, 'createLinearGradient')).toHaveLength(2)
  })

  it('draws no veil at rest, and both at their weights under a dim', () => {
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, tools())
    expect(ops(r, 'fillRect')).toHaveLength(0)
    const s = scene()
    s.dim = 0.5
    const r2 = new Recorder()
    paintGraph(r2 as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    const veils = ops(r2, 'fillRect')
    expect(veils).toHaveLength(2)
    expect(veils[0]!.args[1]).toBeCloseTo(EDGE_VEIL * 0.5)
    expect(veils[1]!.args[1]).toBeCloseTo(NODE_VEIL * 0.5)
    // The edges go under the first veil, the nodes under the second.
    const firstVeil = r2.calls.indexOf(veils[0]!)
    const secondVeil = r2.calls.indexOf(veils[1]!)
    expect(r2.calls.findIndex(c => c.op === 'stroke')).toBeLessThan(firstVeil)
    expect(r2.calls.findIndex(c => c.op === 'fill')).toBeGreaterThan(firstVeil)
    expect(r2.calls.findIndex(c => c.op === 'fill')).toBeLessThan(secondVeil)
  })

  it('batches discs by fill, and leaves a hidden node and one off screen out', () => {
    const s = scene()
    s.hidden[1] = 1
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    const fills = ops(r, 'fill')
    // Nodes 0 and 2 differ in fill; node 1 is hidden and node 3 off screen.
    expect(fills).toHaveLength(2)
    expect(ops(r, 'arc')).toHaveLength(2)
    expect(fills.map(c => c.args[0]).sort()).toEqual(['rgb(1, 1, 1)', 'rgb(2, 2, 2)'])
  })

  it('writes a label with room, line by line, and none without', () => {
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, scene(), CAMERA, VIEW, tools())
    const texts = ops(r, 'fillText')
    expect(texts.map(c => c.args[0])).toEqual(['Zero', 'One', 'more'])
    // Under the disc: the gap and the ascent, then a line apart.
    const px = 11 // labelScreenPx(1)
    const one = texts[1]!
    const more = texts[2]!
    expect(one.args[1]).toBe(150)
    expect(one.args[2]).toBeCloseTo(100 + 6 * S + (LABEL_GAP_EM + LABEL_ASCENT_EM) * px)
    expect((more.args[2] as number) - (one.args[2] as number)).toBeCloseTo(1.2 * px)
    expect(one.args[3]).toBe(PAINTS.inkMuted)
    expect(one.args[5]).toBe(`normal ${px}px sans-serif`)
  })

  it('shows every label under "Always show labels"', () => {
    const s = scene()
    s.alwaysLabels = true
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    expect(ops(r, 'fillText').map(c => c.args[0])).toEqual(['Zero', 'One', 'more', 'Two'])
  })

  it('dims what a search does not match, and marks a match with the accent', () => {
    const s = scene()
    s.matches = new Set([1])
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    for (const c of ops(r, 'stroke').slice(0, 3)) expect(c.args[2]).toBe(0.08)
    const fills = ops(r, 'fill')
    expect(fills.find(c => c.args[1] === 0.18)).toBeDefined()
    expect(fills.find(c => c.args[1] === 1)).toBeDefined()
    // The match's ring, in the accent, 3 body units wide.
    const mark = ops(r, 'stroke').at(-1)!
    expect(mark.args[0]).toBe(PAINTS.accent)
    expect(mark.args[1]).toBeCloseTo(3 * S)
    // Its label in the accent and bold.
    const one = ops(r, 'fillText').find(c => c.args[0] === 'One')!
    expect(one.args[3]).toBe(PAINTS.accent)
    expect(one.args[5]).toBe('600 11px sans-serif')
  })

  it('draws what rose above the veils, in its fading colour', () => {
    const s = scene()
    s.dim = 1
    s.raisedNodes.set(0, { lit: true, t: 0.5 })
    s.raisedEdges.set(0, { lit: true, t: 0.5 })
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    const veils = ops(r, 'fillRect')
    const lastVeil = r.calls.indexOf(veils[1]!)
    const after = r.calls.slice(lastVeil)
    // The raised edge: halfway from grey to blue, and halfway to twice the
    // width (the edge width at zoom 1 is the body scale).
    const edge = after.find(c => c.op === 'stroke')!
    expect(edge.args[0]).toBe('rgba(50, 50, 150, 1)')
    expect(edge.args[1]).toBeCloseTo(S * 1.5)
    // The raised disc: halfway between its rest and lit fills.
    const disc = after.find(c => c.op === 'fill')!
    expect(disc.args[0]).toBe('rgba(5, 5, 5, 1)')
    // Its label fades from the muted ink toward the lit colour.
    const text = after.find(c => c.op === 'fillText')!
    expect(text.args[0]).toBe('Zero')
    expect(text.args[3]).toBe('rgba(55, 55, 55, 1)')
    // And it was not drawn under the veil as well.
    expect(ops(r, 'fillText').filter(c => c.args[0] === 'Zero')).toHaveLength(1)
  })

  it('thickens a hovered tag ring, and draws a tag as a ring', () => {
    const s = scene()
    s.tag[2] = 1
    s.hoveredNode = 2
    const r = new Recorder()
    paintGraph(r as unknown as CanvasRenderingContext2D, s, CAMERA, VIEW, tools())
    const ring = ops(r, 'stroke').find(c => c.args[0] === 'rgb(2, 2, 2)')!
    expect(ring).toBeDefined()
    expect(ring.args[1]).toBeCloseTo(3 * S)
    expect(ops(r, 'fill').find(c => c.args[0] === 'rgb(2, 2, 2)')).toBeUndefined()
  })
})
