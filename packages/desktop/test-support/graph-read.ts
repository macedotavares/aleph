// The graph as a window reads it (EA14b; EA14d, part 3): the kept graph
// opened from its chunks as a shape by slot, every node's id and label read
// by slot, as nodes and edges by id for a test to compare.

import { GRAPH_EDGE_LINK, GRAPH_NODE_DAY, GRAPH_NODE_OPTION, GRAPH_NODE_TAG } from '@aleph/shared'
import type { Ctx } from '../electron/main/services/context.js'
import { graphNames, openGraph } from '../electron/main/services/graph-kept.js'
import { HeldGraph, shapeOf } from '../src/lib/held-graph.js'

export interface ReadNode {
  id: string
  kind: 'block' | 'tag'
  label: string
  tag: string | null
  /** A calendar day. */
  day?: true
  /** A fixed field's option. */
  option?: true
  degree: number
  x: number | null
  y: number | null
}

export interface ReadEdge {
  source: string
  target: string
  kind: 'link' | 'supertag'
}

export function readGraph(ctx: Ctx): { nodes: ReadNode[]; edges: ReadEdge[] } {
  const shape = shapeOf(new HeldGraph(openGraph(ctx, 0)))
  const names = graphNames(ctx, [...shape.slots])
  const nodes: ReadNode[] = []
  shape.slots.forEach((_, i) => {
    const tag = shape.tag[i]!
    nodes.push({
      id: names.ids[i]!,
      kind: shape.kind[i] === GRAPH_NODE_TAG ? 'tag' : 'block',
      label: names.labels[i] ?? '',
      tag: tag < 0 ? null : (shape.tags[tag] ?? null),
      ...(shape.kind[i] === GRAPH_NODE_DAY ? { day: true as const } : {}),
      ...(shape.kind[i] === GRAPH_NODE_OPTION ? { option: true as const } : {}),
      degree: shape.degree[i]!,
      x: Number.isNaN(shape.x[i]!) ? null : shape.x[i]!,
      y: Number.isNaN(shape.y[i]!) ? null : shape.y[i]!,
    })
  })
  const edges: ReadEdge[] = []
  for (let e = 0; e < shape.source.length; e++) {
    edges.push({
      source: nodes[shape.source[e]!]!.id,
      target: nodes[shape.target[e]!]!.id,
      kind: shape.edgeKind[e] === GRAPH_EDGE_LINK ? 'link' : 'supertag',
    })
  }
  return { nodes, edges }
}
