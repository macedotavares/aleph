import { LABEL_MIN_ZOOM } from './graph-labels.js'
import type { LayoutForces } from './graph-layout.js'
import type { SettleForces } from './graph-settle.js'

// The tuning sliders (TASKS.md, 2026-10-01): the graph's constants, exposed
// Obsidian-style while their values are being chosen, and probably removed
// once they settle. `fadeZoom` is the zoom below which no label shows; the
// rest are the layout's forces and the drawing's sizes. The defaults are
// today's behaviour, and the values persist locally so a tuning session
// survives a relaunch.
export interface GraphTuning {
  fadeZoom: number
  nodeSize: number
  linkWidth: number
  centreForce: number
  repelForce: number
  linkForce: number
  linkDistance: number
}
export const DEFAULT_TUNING: GraphTuning = {
  fadeZoom: LABEL_MIN_ZOOM,
  nodeSize: 1,
  linkWidth: 1,
  centreForce: 0,
  repelForce: 7.3,
  linkForce: 0.4,
  linkDistance: 70,
}
export const TUNING_KEY = 'graph-tuning'
export function loadTuning(): GraphTuning {
  try {
    const raw = globalThis.localStorage?.getItem(TUNING_KEY)
    if (raw) return { ...DEFAULT_TUNING, ...(JSON.parse(raw) as Partial<GraphTuning>) }
  } catch {
    // why: unreadable or unavailable; the defaults stand.
  }
  return { ...DEFAULT_TUNING }
}
// `force`: the slider changes the layout, so moving it re-settles the
// layout live; the others change only the drawing and apply on the spot.
export const TUNING_SLIDERS: Array<{ key: keyof GraphTuning; label: string; min: number; max: number; step: number; force: boolean }> = [
  { key: 'fadeZoom', label: 'Text fade threshold', min: 0.2, max: 3, step: 0.05, force: false },
  { key: 'nodeSize', label: 'Node size', min: 0.5, max: 3, step: 0.05, force: true },
  { key: 'linkWidth', label: 'Link thickness', min: 0.5, max: 3, step: 0.05, force: false },
  { key: 'centreForce', label: 'Centre force', min: 0, max: 1, step: 0.01, force: true },
  { key: 'repelForce', label: 'Repel force', min: 0, max: 20, step: 0.25, force: true },
  { key: 'linkForce', label: 'Link force', min: 0, max: 1, step: 0.01, force: true },
  { key: 'linkDistance', label: 'Link distance', min: 30, max: 400, step: 2, force: true },
]

/**
 * The tuning's forces in cosmos.gl's terms, tuned to measures (part 1d, your
 * answer of 2026-11-11; docs/plans/ea14-the-graph-at-a-million.md): at
 * today's sliders, cosmos.gl's repulsion 32 spreads evalspace's graph as wide
 * as today's layout, its linked neighbours nearer than today's; each link's
 * rest length is the same, where cosmos.gl's default varies it by up to a
 * fifth. Then a finish parts the discs it leaves piled up (`FINISH`).
 */
export function cosmosForces(t: GraphTuning, decay: number): LayoutForces {
  return {
    linkDistance: t.linkDistance,
    linkSpring: t.linkForce / 0.4,
    repulsion: (t.repelForce / 7.3) * 32,
    gravity: 0.1 + t.centreForce,
    centre: 0,
    friction: 0.85,
    decay,
    collision: 1,
    padding: 3,
    linkVariation: [1, 1],
  }
}

/** The tuning's forces for a neighbourhood's settle: today's d3-force. */
export function settleForces(t: GraphTuning): SettleForces {
  return {
    linkDistance: t.linkDistance,
    linkStrength: t.linkForce,
    charge: -30 * t.repelForce,
    distanceMax: Math.max(400, t.linkDistance * 2),
    collidePad: 3,
  }
}
