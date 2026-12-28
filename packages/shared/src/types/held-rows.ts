import type { ViewGroup } from './view.js'

/**
 * What places a list's rows on screen besides your order: its view, when it
 * sorts or groups, and the filter it shows under, each as text. A window read
 * answers it, and the window keeps it with the rows it holds there: read
 * under another one, they are let go.
 */
export interface ListPlacing {
  view: string | null
  filter: string | null
}

/**
 * Rows added by hand one after another in a list a view orders or filters
 * (macedotavares/aleph-backlog#2153), which stay where they were made while
 * their page is open. Rows are named by their blocks, which a list holds once
 * at most and a reload keeps.
 */
export interface HeldRun {
  /** The rows in the order shown; one an undo took away keeps its place for a redo. */
  ids: readonly string[]
  /** The older rows shown above the run and below it as it was made, in its group, the nearest first. */
  above: readonly string[]
  below: readonly string[]
  /** The side the row it was made beside is on: it was made `after` a row above it, or `before` one below. */
  side: 'after' | 'before'
  /** The group it stands in: null in a list that groups none, left out where the list was not read yet. */
  group?: ViewGroup | null
}

/** The rows the window holds in one list, its runs in the order shown. */
export interface HeldRows {
  parentId: string
  /** What placed the list as they were held; null when no read has said. */
  placing: ListPlacing | null
  runs: readonly HeldRun[]
}
