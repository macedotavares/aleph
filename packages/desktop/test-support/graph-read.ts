// The graph as a window reads it (EA14b): the kept graph opened from its
// chunks, every node named, as nodes and edges by id.

import type { GraphData } from '@aleph/shared'
import { GRAPH_NODE_WORDS } from '@aleph/shared'
import type { Ctx } from '../electron/main/services/context.js'
import { graphNames, openGraph } from '../electron/main/services/graph-kept.js'
import { HeldGraph, graphDataOf } from '../src/lib/held-graph.js'

export function readGraph(ctx: Ctx): GraphData {
  const held = new HeldGraph(openGraph(ctx, 0))
  const slots: number[] = []
  for (let slot = 0; slot < held.nodeSlots; slot++) if (held.nodes[slot * GRAPH_NODE_WORDS] !== 0) slots.push(slot)
  const names = graphNames(ctx, slots)
  const ids = new Map<number, string>()
  const labels = new Map<number, string>()
  names.slots.forEach((slot, i) => {
    if (names.ids[i] !== null && names.ids[i] !== undefined) ids.set(slot, names.ids[i]!)
    if (names.labels[i] !== null && names.labels[i] !== undefined) labels.set(slot, names.labels[i]!)
  })
  return graphDataOf(held, ids, labels)
}
