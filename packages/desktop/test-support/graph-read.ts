// The graph as a window reads it (EA14b; EA14d, part 3): the kept graph
// opened from its chunks as a shape by slot, every node's id and label read
// by slot, as nodes and edges by id for a test to compare.

import { GRAPH_EDGE_LINK, GRAPH_NODE_DAY, GRAPH_NODE_OPTION, GRAPH_NODE_TAG, present } from '@aleph/shared'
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
    const tag = present(shape.tag[i])
    nodes.push({
      id: present(names.ids[i]),
      kind: shape.kind[i] === GRAPH_NODE_TAG ? 'tag' : 'block',
      label: names.labels[i] ?? '',
      tag: tag < 0 ? null : (shape.tags[tag] ?? null),
      ...(shape.kind[i] === GRAPH_NODE_DAY ? { day: true as const } : {}),
      ...(shape.kind[i] === GRAPH_NODE_OPTION ? { option: true as const } : {}),
      degree: present(shape.degree[i]),
      x: Number.isNaN(present(shape.x[i])) ? null : present(shape.x[i]),
      y: Number.isNaN(present(shape.y[i])) ? null : present(shape.y[i]),
    })
  })
  const edges: ReadEdge[] = []
  for (let e = 0; e < shape.source.length; e++) {
    edges.push({
      source: present(nodes[present(shape.source[e])]).id,
      target: present(nodes[present(shape.target[e])]).id,
      kind: shape.edgeKind[e] === GRAPH_EDGE_LINK ? 'link' : 'supertag',
    })
  }
  return { nodes, edges }
}
