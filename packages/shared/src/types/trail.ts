// Trails (TQ, docs/plans/trail-queries.md): "connect X to Y", the paths
// through the graph between two nodes, ranked, a few that differ, each hop
// saying why it exists.

import type { ReferenceEntry } from './block.js'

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
  /** Each edge's cost, before the stops' own. */
  cost: {
    /** A field whose value is the next stop, read either way. */
    field: 0.5,
    /** A link in a row's text. */
    link: 1.0,
    /** A node placed in a second place. */
    clone: 1.0,
    /** Two blocks with a tag in common, before the tag's own size. */
    tag: 2.0,
    /** A row and the block it sits under. */
    parent: 3.0,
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

/** What a hop goes through. Meaning hops, from the vectors, come with TQ2. */
export type TrailHopKind = 'field' | 'link' | 'clone' | 'tag' | 'parent'

/** One hop of a path, into its stop. */
export interface TrailHop {
  kind: TrailHopKind
  /**
   * How the hop reads into its stop, after the stop before it: "projecto"
   * (its projecto is the stop), "is the participantes of", "mentioned in",
   * "under", "holds", "also under", "both #colega".
   */
  reason: string
}

/** One path from X to Y. */
export interface TrailPath {
  /** The stops, X first and Y last, each at its home placement with its path. */
  stops: ReferenceEntry[]
  /** The hop into each stop after the first: `hops[i]` leads into `stops[i + 1]`. */
  hops: TrailHop[]
  /** What the search paid for it, the stops' own costs included. */
  cost: number
}

/** The answer to "connect X to Y". */
export interface TrailAnswer {
  from: string
  to: string
  /** The paths, cheapest first; empty with `none` saying why. */
  paths: TrailPath[]
  /** No paths: X and Y are one node, or nothing joins them within the hops. */
  none?: 'same' | 'no-path'
}
