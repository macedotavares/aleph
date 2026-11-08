// cosmos.gl: its own drawing with the layout off, and its layout on the GPU.
// It draws on its own frame loop, so a frame is timed as the gap between the
// window's frames while the camera moves.
import { Graph as Cosmos } from '@cosmos.gl/graph'
import { H, W, colour, frame, log, positionsFor, radius, result, saveLayout, seedPositions, sleep, stats, type Graph } from './common.js'

function setup(g: Graph, pos: Float32Array, simulate: boolean, extra: Record<string, unknown> = {}) {
  const div = document.createElement('div')
  div.id = 'cosmos'
  div.style.width = `${W}px`
  div.style.height = `${H}px`
  document.body.appendChild(div)
  const cosmos = new Cosmos(div, {
    spaceSize: 8192, pixelRatio: 2, enableSimulation: simulate, transitionDuration: 0,
    fitViewOnInit: true, fitViewDelay: 0, backgroundColor: '#fafaf8', scalePointsOnZoom: false,
    renderLinks: true, linkBlending: true, linkDefaultWidth: 1, randomSeed: 1, attribution: '',
    ...extra,
  })
  const colours = new Float32Array(4 * g.n)
  const sizes = new Float32Array(g.n)
  for (let i = 0; i < g.n; i++) {
    colours.set(colour(g, i), 4 * i)
    sizes[i] = radius(g, i) * 2
  }
  const links: number[] = []
  for (let e = 0; e < g.m; e++) if (g.edgeKind[e] === 0) links.push(g.edges[2 * e]!, g.edges[2 * e + 1]!)
  return { cosmos, colours, sizes, links: new Float32Array(links), pos }
}

async function frameGaps(count: number, each?: (f: number) => void): Promise<number[]> {
  const gaps: number[] = []
  let last = await frame()
  for (let f = 0; f < count; f++) {
    each?.(f)
    const t = await frame()
    gaps.push(t - last)
    last = t
  }
  return gaps
}

export async function drawCosmos(g: Graph, size: string, layout?: string): Promise<void> {
  const t0 = performance.now()
  const { cosmos, colours, sizes, links, pos } = setup(g, positionsFor(g, layout), false)
  await cosmos.ready
  cosmos.setPointPositions(pos)
  cosmos.setPointColors(colours)
  cosmos.setPointSizes(sizes)
  cosmos.setLinks(links)
  cosmos.render()
  await frameGaps(30)
  const setupMs = performance.now() - t0
  const base = cosmos.getZoomLevel()
  const out: Record<string, unknown> = { renderer: 'cosmos', layout: layout ?? 'seed', setupMs: Math.round(setupMs) }
  out['idle'] = stats(await frameGaps(60))
  for (const [view, zoom] of [['all', 1], ['in', 8]] as const) {
    const gaps = await frameGaps(120, f => cosmos.setZoomLevel(base * zoom * (1 + 0.15 * Math.sin((f / 120) * Math.PI * 2)), 0))
    out[`lines/${view}`] = stats(gaps)
    log(`cosmos ${size} ${view} ${JSON.stringify(stats(gaps))}`)
  }
  result(out)
}

export async function layoutCosmos(g: Graph, size: string): Promise<void> {
  const maxMs = Number(new URLSearchParams(location.search).get('maxMs') ?? 600_000)
  const ticks: number[] = []
  let last = 0
  let ended = false
  const t0 = performance.now()
  const { cosmos, colours, sizes, links, pos } = setup(g, seedPositions(g), true, {
    onSimulationTick: () => { const t = performance.now(); if (last) ticks.push(t - last); last = t },
    onSimulationEnd: () => { ended = true },
  })
  await cosmos.ready
  cosmos.setPointPositions(pos)
  cosmos.setPointColors(colours)
  cosmos.setPointSizes(sizes)
  cosmos.setLinks(links)
  cosmos.render()
  const firstFrame = performance.now() - t0
  const started = performance.now()
  while (!ended && performance.now() - started < maxMs) await sleep(250)
  const total = performance.now() - started
  cosmos.pause()
  const p = cosmos.getPointPositions()
  saveLayout(`cosmos-${size}.bin`, new Float32Array(p))
  result({ layout: 'cosmos', firstFrameMs: Math.round(firstFrame), ticks: ticks.length, tick: stats(ticks), totalMs: Math.round(total), ended })
}
