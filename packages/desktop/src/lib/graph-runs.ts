import { nodeRadiusFor } from './graph-node-size.js'
import type { GraphShape } from './held-graph.js'
import type { LocalShape } from './graph-local.js'

/** A local graph's shape (EA14e), where the map's is the whole graph's. */
export const isLocal = (shape: GraphShape): shape is LocalShape => 'focus' in shape

/**
 * The local graph's room for labels (EA14e, your answer of 2026-11-13: every
 * label readable at any depth): its settle keeps each node apart from the
 * others with its label as one box (`LabelBoxes`), as the label stands on
 * screen at zoom 1, this many times over: a label fades in from where it
 * has room to a fifth further in (`labelOpacity`), so each is fully in from
 * zoom 1.
 */
export const LABEL_ROOM = 1.2
/** Past this many nodes a local graph's labels come in by zoom, as the map's do: a screen holds no more. */
export const ROOM_MOST = 400
/** The repulsion in a local graph with room for its labels, of the map's: the boxes keep the nodes apart, and the neighbourhood packs. */
export const LOCAL_CHARGE = 0.3

/** A node's radius, by its links alone, tagged or not (`lib/graph-node-size.ts`). */
export function nodeRadius(shape: GraphShape, i: number): number {
  return nodeRadiusFor(Number(shape.degree[i]))
}

// The layout (EA14d, docs/plans/ea14-the-graph-at-a-million.md). cosmos.gl
// on the GPU moves the whole graph (lib/graph-layout.ts): a first layout, a
// flipped switch, a force slider. Today's d3-force settles a neighbourhood
// on a thread of its own (lib/graph-settle.ts): a drag's release, and an
// open that finds a few nodes new beside placed ones.
/** New nodes a neighbourhood's settle places at an open; past it, the whole graph's layout. */
export const LOCAL_MOST = 2_000
/** How warm each run starts, and its steps from an alpha of 1 to cosmos.gl's floor. */
export const FIRST_RUN = { alpha: 1, decay: 300 }
export const REFLOW_RUN = { alpha: 0.6, decay: 200 }
export const TUNE_RUN = { alpha: 0.3, decay: 150 }

/**
 * The whole graph's run ends with a finish on a thread of its own: cosmos.gl
 * gives the arrangement, and today's d3-force settles it, a run from full
 * warmth. cosmos.gl's repulsion is approximate at close range and its
 * collision sees a few nodes a cell, so discs pile up where nodes are dense
 * (42% of evalspace's covered by another, where today's layout covers 1.5%);
 * finished, the layout beats today's on every measure (docs/plans/
 * ea14-the-graph-at-a-million.md, part 1d), in 0.6 s at evalspace's size.
 * Today's forces cost about a second a tick at 100,000 nodes: past
 * `fullMost` the finish is the collision alone, a hundred ticks, its pairs
 * found by a grid (lib/graph-settle.ts): 2.1 s at 100,000 nodes, 28 s at a
 * million (EA14d, part 6), where d3's quadtree took 30 s and five minutes.
 */
export const FINISH = { alpha: 1, fullMost: 50_000, ticks: 100, pad: 1 }

/**
 * The first layout in levels (EA14d, part 4; lib/graph-levels.ts), past this
 * many shown nodes and none placed: a summary of a few thousand first, each
 * level after about eight times as many. Below it a first layout is one run,
 * as evalspace's is, where the forces were tuned (part 1d). At 100,000 nodes
 * the shape shows at 1.5 s where one run took 10.4 s, and the runs end at
 * 7.0 s, its linked neighbours nearer and its tag groups further apart.
 */
export const LEVELS_FROM = 20_000
/** A level after the first: warm enough to spread its new nodes, its 90 steps a third of a first layout's. */
export const LEVEL_RUN = { alpha: 0.5, decay: 100 }

/**
 * A whole layout's phases timed in advance, for the badge's progress: a run
 * of cosmos.gl's, four steps a frame where they're cheap, 0.65 µs a node a
 * step where they aren't (EA14d, part 4, at 100,000 and a million); the
 * finish, 0.28 µs a node a tick (the collision alone, 0.21 at 100,000 and
 * 0.28 at a million, part 6), 3.4 today's forces (evalspace's, 74 ticks from
 * full warmth).
 */
export function runMs(count: number, run: { alpha: number; decay: number }): number {
  const steps = (run.decay * Math.log(Math.max(run.alpha, 0.0011) / 1e-3)) / Math.log(1e3)
  return steps * Math.max(1000 / 60 / 4, count * 0.00065)
}
export function finishMs(count: number): number {
  return count <= FINISH.fullMost ? 74 * count * 0.0034 : FINISH.ticks * count * 0.00028
}
/** The badge names the whole layout once it has run this long. */
export const LAYING_OUT_AFTER_MS = 300
/**
 * A first layout is named; another whole layout only when it's expected to
 * take this long: a reflow at evalspace's size moves for about 1.4 s, its
 * nodes travelling, and a badge flashing at each switch would be noise.
 */
export const NAMED_FROM_MS = 3_000
