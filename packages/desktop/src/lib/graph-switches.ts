import { GRAPH_NODE_BLOCK, GRAPH_NODE_DAY, GRAPH_NODE_TAG } from '@aleph/shared'
import type { GraphShape } from './held-graph.js'

// The Graph's switches: what each hides, and the card's state kept on this
// computer (components/GraphView.tsx, CH3 step 4).

/** A block with no tag: a calendar day too. */
export const isMuted = (shape: GraphShape, i: number): boolean => shape.kind[i] !== GRAPH_NODE_TAG && Number(shape.tag[i]) < 0

/** The node's tag's name: a block's first tag, a tag node's own; null for none. */
export const tagName = (shape: GraphShape, i: number): string | null => (Number(shape.tag[i]) < 0 ? null : (shape.tags[Number(shape.tag[i])] ?? null))

/** The card's switches that hide nodes. */
export interface Visibility {
  showTags: boolean
  showUntagged: boolean
  showDays: boolean
}

/** What the switches hide. */
export function hiddenBy(shape: GraphShape, i: number, v: Visibility): boolean {
  const kind = shape.kind[i]
  return (!v.showTags && kind === GRAPH_NODE_TAG) || (!v.showUntagged && isMuted(shape, i)) || (!v.showDays && kind === GRAPH_NODE_DAY)
}

/** The switches that hide node `i`, by their names on the card, in the card's order. */
export function hidingSwitches(shape: GraphShape, i: number, v: Visibility): string[] {
  const kind = shape.kind[i]
  const out: string[] = []
  if (!v.showTags && kind === GRAPH_NODE_TAG) out.push('Show tags')
  if (!v.showUntagged && isMuted(shape, i)) out.push('Show untagged')
  if (!v.showDays && kind === GRAPH_NODE_DAY) out.push('Show days')
  return out
}

export const SWITCH_ORDER = ['Show tags', 'Show untagged', 'Show days']

/**
 * The untagged blocks the card's line filter hides with their lines (backlog
 * #2139): a block with no tag, no day, and at least one line, every one of
 * which the card leaves out (`lineOff`: Show properties off, or each of its
 * properties unticked). A line a link in text joins too is never left out, so
 * its node stays. Tags, tagged blocks and days stay whatever their lines say.
 * 1 for a node hidden so.
 */
export function hiddenWithLines(shape: GraphShape, lineOff: Uint8Array): Uint8Array {
  const n = shape.kind.length
  const out = new Uint8Array(n)
  if (!lineOff.includes(1)) return out
  // 0: no line yet; 1: every line so far left out; 2: a line shows.
  const lines = new Uint8Array(n)
  const mark = (end: number, left: number) => {
    if (lines[end] !== 2) lines[end] = left
  }
  for (let e = 0; e < shape.source.length; e++) {
    const left = lineOff[e] !== 0 ? 1 : 2
    mark(Number(shape.source[e]), left)
    mark(Number(shape.target[e]), left)
  }
  for (let i = 0; i < n; i++) out[i] = lines[i] === 1 && shape.kind[i] === GRAPH_NODE_BLOCK && Number(shape.tag[i]) < 0 ? 1 : 0
  return out
}

export interface GraphSwitches {
  panelOpen: boolean
  showTags: boolean
  showUntagged: boolean
  showDays: boolean
  showProperties: boolean
}
export const DEFAULT_SWITCHES: GraphSwitches = {
  panelOpen: true,
  // Off on first load (TASKS.md, 2026-09-30): the graph opens on the nodes
  // and their links, and the tag rings come in when asked for.
  showTags: false,
  showUntagged: true,
  // The calendar's days, on until you leave them out (your Inbox, 2026-10-28).
  showDays: true,
  // The lines the properties draw; those of links in the text always show (backlog #2093).
  showProperties: true,
}
export const SWITCHES_KEY = 'graph-switches'
export function loadSwitches(): GraphSwitches {
  const switches = { ...DEFAULT_SWITCHES }
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(SWITCHES_KEY) ?? 'null') as Record<string, unknown> | null
    if (raw) {
      for (const key of Object.keys(switches) as Array<keyof GraphSwitches>) {
        const value = raw[key]
        if (typeof value === 'boolean') switches[key] = value
      }
    }
  } catch {
    // why: unreadable or unavailable; the defaults stand.
  }
  return switches
}
