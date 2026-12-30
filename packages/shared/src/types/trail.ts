// Trails (TQ, docs/plans/trail-queries.md): "connect X to Y", the paths
// through the graph between two nodes, ranked, a few that differ, each hop
// saying why it exists.

import type { DeletedRendering } from './block.js'
import type { PastedRows } from './rows-clipboard.js'

/**
 * The tunables, in one place: the edges' costs and the search's limits.
 * Starting points, judged by reading answers on real notes (the plan's
 * evaluation, TQ2).
 */
export const TRAIL_CONFIG = {
  /** The most hops a path takes. */
  maxHops: 6,
  /** The most paths an answer lists. */
  results: 5,
  /**
   * A stop passes no path along a relation it has with more than this many
   * blocks, X aside (your answer, 2026-10-20): the company most people work
   * at, a list of 67 rows, a person mentioned in 44 say nothing of any one.
   */
  fanOutCap: 20,
  /** Each edge's cost, before the stops' own. */
  cost: {
    /** A field whose value is the next stop, read either way. */
    field: 0.5,
    /** A link in a row's text. */
    link: 1.0,
    /** A node placed in a second place. */
    clone: 1.0,
    /** A row and the block it sits under. */
    parent: 3.0,
    /** Two blocks close in meaning, before what their distance adds (`meaning.scale`). */
    meaning: 1.5,
  },
  /**
   * Meaning hops (TQ2): between a block near X and one near Y, close by
   * their rank vectors (RB1's), and tied by nothing yet.
   */
  meaning: {
    /** How many blocks each side holds: the nearest X, and the nearest Y, through explicit hops. */
    side: 300,
    /** The lowest cosine a meaning hop takes, in the shipped model's scores: Related's floor (`RELATED_CONFIG.minScore`). */
    threshold: 0.55,
    /** A block's meaning hops, its best on the other side. */
    perBlock: 3,
    /**
     * A meaning hop costs `cost.meaning + scale × (1 − cosine)`: a hop at the
     * threshold costs 1.2 more than one between two blocks that say the same,
     * as with granite-97m (10 at 0.88).
     */
    scale: 2.67,
  },
  /** A hop walked lately (the activity log) costs this much of what it would. */
  walked: 0.8,
  /** How many of the latest page views the walked hops are read from. */
  walkedViews: 500,
  /** A found path's hops cost this many times more in the next search. */
  diversityPenalty: 3,
  /**
   * A path is listed when it brings this many stops between X and Y that a
   * listed one lacks, or all of its own when it has fewer: one stop swapped
   * is the same way round.
   */
  newStops: 2,
  /** The most searches a question runs to find its paths. */
  maxSearches: 15,
} as const

/** The meaning hops' tunables as numbers, for the evaluation script to try others. */
export type TrailMeaningTunables = { -readonly [K in keyof typeof TRAIL_CONFIG.meaning]: number }

/**
 * What a hop goes through: what you wrote, or meaning (TQ2), from the
 * vectors. A shared tag, or a value of a field with fixed values, says what
 * kind of thing two blocks are, and joins nothing (your answer, 2026-10-20).
 */
export type TrailHopKind = 'field' | 'link' | 'clone' | 'parent' | 'meaning'

/** One hop of a path, into its stop. */
export interface TrailHop {
  kind: TrailHopKind
  /**
   * How the hop reads into its stop, after the stop before it: "projecto"
   * (its projecto is the stop), "is the participantes of", "mentioned in",
   * "under", "holds", "also under", "close in meaning".
   */
  reason: string
  /** A meaning hop's cosine. */
  score?: number
}

/** One path from X to Y. */
export interface TrailPath {
  /** The stops' ids, X first and Y last. */
  stops: string[]
  /** The hop into each stop after the first: `hops[i]` leads into `stops[i + 1]`. */
  hops: TrailHop[]
  /**
   * Each stop's row as Keep writes it (TQ5): the hop into it, an arrow and
   * the stop's link, the first "from", in Org's inline syntax, so the answer
   * shows the rows the trail will hold.
   */
  rows: string[]
  /** What the search paid for it, the stops' own costs included. */
  cost: number
  /**
   * The paths the same way as this one (2026-11-14): each stop of theirs
   * this one lacks stands where one of its stands, with the same tags (one at
   * least) and the same kinds of link to the same neighbours, as four weekly
   * meetings of one project do. This one is the cheapest; the answer lists
   * them under it, "and 3 more like it", cheapest first.
   */
  alike?: TrailPath[]
}

/** The answer to "connect X to Y". */
export interface TrailAnswer {
  from: string
  to: string
  /** The paths, cheapest first; empty with `none` saying why. */
  paths: TrailPath[]
  /**
   * No paths: X and Y are one node, nothing joins them within the hops, or
   * every way that does was dismissed (`no-other`, TQ3).
   */
  none?: 'same' | 'no-path' | 'no-other'
  /** Nothing you wrote joins them within the hops: the one path is the best by meaning. */
  noExplicit?: true
  /** The semantic index is still embedding the workspace: meaning hops may be missing. */
  indexing?: true
}

/** A path as Keep takes it: its stops' ids, X first and Y last, and the hop into each after the first. */
export interface TrailPathIds {
  stops: string[]
  hops: TrailHop[]
}

/** Keep (TQ3): the question and one of its paths, kept as a trail on today's day. */
export interface KeepTrailRequest {
  from: string
  to: string
  path: TrailPathIds
}

/** What Keep made: the trail, the day it landed on, and the paste for undo to take back. */
export interface KeptTrail {
  trailId: string
  dayId: string
  pasted: PastedRows
}

/** Answer again's Keep (TQ3): the trail's rows give way to another path. */
export interface ReplaceTrailPathRequest {
  trailId: string
  path: TrailPathIds
}

/**
 * What a replace did: each row under the trail taken as Delete takes it
 * (a row whose one place is the trail to the Trash, a clone's place
 * lifted), in order, then the paste of the new path's rows.
 */
export interface ReplacedTrailPath {
  removed: Array<{ placementId: string; blockId: string; position: string; done: DeletedRendering }>
  pasted: PastedRows
}

/**
 * A trail as the index holds it (TQ3): its question, from `:FROM:` and
 * `:TO:`, and its path as its rows read.
 */
export interface TrailRecord {
  id: string
  /** X, or null when `:FROM:` is text and no link. */
  from: string | null
  fromLabel: string
  /** Y, or null when `:TO:` is text and no link. */
  to: string | null
  toLabel: string
  /** Each row's first `id:` link, in order: a row with none is passed over. */
  stops: string[]
}
