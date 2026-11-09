// The window's copy of the kept graph (EA14b,
// docs/plans/ea14-the-graph-at-a-million.md, §1): each node's and each edge's
// record by slot, as the main process keeps them (`graph-kept.ts`), opened
// whole (`open_graph`) and kept by each change set's `graph` part, which says
// how each slot it changed stands now. Labels and ids are asked by slot.

import type { GraphData, GraphDelta, GraphEdge, GraphNode, GraphOpen } from '@aleph/shared'
import { GRAPH_CHUNK, GRAPH_EDGE_LINK, GRAPH_EDGE_WORDS, GRAPH_NODE_DAY, GRAPH_NODE_TAG, GRAPH_NODE_WORDS } from '@aleph/shared'

export class HeldGraph {
  /** Node records, `GRAPH_NODE_WORDS` words a slot: kind and tag as integers. */
  nodes: Int32Array
  /** The same bytes as floats: a slot's x and y at words 2 and 3, NaN for no place. */
  places: Float32Array
  /** Edge records, `GRAPH_EDGE_WORDS` words a slot. */
  edges: Int32Array
  /** One past the highest node slot and edge slot held; a slot below may be empty (kind 0). */
  nodeSlots: number
  edgeSlots: number
  readonly tags: string[]
  /** The last change set the copy holds. */
  seq: number

  constructor(open: GraphOpen) {
    const nodeBytes = new Uint8Array(Math.max(open.nodes.length * GRAPH_CHUNK, open.nodeSlots) * GRAPH_NODE_WORDS * 4)
    open.nodes.forEach((chunk, i) => nodeBytes.set(chunk, i * GRAPH_CHUNK * GRAPH_NODE_WORDS * 4))
    this.nodes = new Int32Array(nodeBytes.buffer)
    this.places = new Float32Array(nodeBytes.buffer)
    const edgeBytes = new Uint8Array(Math.max(open.edges.length * GRAPH_CHUNK, open.edgeSlots) * GRAPH_EDGE_WORDS * 4)
    open.edges.forEach((chunk, i) => edgeBytes.set(chunk, i * GRAPH_CHUNK * GRAPH_EDGE_WORDS * 4))
    this.edges = new Int32Array(edgeBytes.buffer)
    this.nodeSlots = open.nodeSlots
    this.edgeSlots = open.edgeSlots
    this.tags = [...open.tags]
    this.seq = open.seq
  }

  /**
   * A change set's part, applied: false when the graph was built again and
   * is to be opened whole.
   */
  apply(seq: number, delta: GraphDelta): boolean {
    if (seq <= this.seq) return true
    this.seq = seq
    if (delta.whole === true) return false
    for (const [index, tag] of delta.tags) this.tags[index] = tag
    for (let i = 0; i < delta.nodes.length; i += 5) {
      const slot = delta.nodes[i]!
      this.holdNode(slot)
      const at = slot * GRAPH_NODE_WORDS
      this.nodes[at] = delta.nodes[i + 1]!
      this.nodes[at + 1] = delta.nodes[i + 2]!
      this.places[at + 2] = delta.nodes[i + 3]!
      this.places[at + 3] = delta.nodes[i + 4]!
    }
    for (let i = 0; i < delta.edges.length; i += 4) {
      const slot = delta.edges[i]!
      this.holdEdge(slot)
      this.edges.set([delta.edges[i + 1]!, delta.edges[i + 2]!, delta.edges[i + 3]!], slot * GRAPH_EDGE_WORDS)
    }
    return true
  }

  /** Room for a node slot, the arrays doubled when it lies past them. */
  private holdNode(slot: number): void {
    if (slot >= this.nodeSlots) this.nodeSlots = slot + 1
    if ((slot + 1) * GRAPH_NODE_WORDS <= this.nodes.length) return
    const bytes = new Uint8Array(Math.max(this.nodes.length * 2, (slot + 1) * GRAPH_NODE_WORDS, GRAPH_CHUNK * GRAPH_NODE_WORDS) * 4)
    bytes.set(new Uint8Array(this.nodes.buffer))
    this.nodes = new Int32Array(bytes.buffer)
    this.places = new Float32Array(bytes.buffer)
  }

  private holdEdge(slot: number): void {
    if (slot >= this.edgeSlots) this.edgeSlots = slot + 1
    if ((slot + 1) * GRAPH_EDGE_WORDS <= this.edges.length) return
    const edges = new Int32Array(Math.max(this.edges.length * 2, (slot + 1) * GRAPH_EDGE_WORDS, GRAPH_CHUNK * GRAPH_EDGE_WORDS))
    edges.set(this.edges)
    this.edges = edges
  }
}

/**
 * A copy as nodes and edges by id, each node with its degree, for the
 * canvas that draws them today: the slots whose ids are known.
 */
export function graphDataOf(held: HeldGraph, ids: ReadonlyMap<number, string>, labels: ReadonlyMap<number, string>): GraphData {
  const degree = new Map<number, number>()
  const edges: GraphEdge[] = []
  for (let slot = 0; slot < held.edgeSlots; slot++) {
    const at = slot * GRAPH_EDGE_WORDS
    const kind = held.edges[at + 2]!
    if (kind === 0) continue
    const s = held.edges[at]!
    const t = held.edges[at + 1]!
    const source = ids.get(s)
    const target = ids.get(t)
    if (source === undefined || target === undefined) continue
    degree.set(s, (degree.get(s) ?? 0) + 1)
    degree.set(t, (degree.get(t) ?? 0) + 1)
    edges.push({ source, target, kind: kind === GRAPH_EDGE_LINK ? 'link' : 'supertag' })
  }
  const nodes: GraphNode[] = []
  for (let slot = 0; slot < held.nodeSlots; slot++) {
    const at = slot * GRAPH_NODE_WORDS
    const kind = held.nodes[at]!
    const id = ids.get(slot)
    if (kind === 0 || id === undefined) continue
    const tag = held.nodes[at + 1]!
    const x = held.places[at + 2]!
    const y = held.places[at + 3]!
    nodes.push({
      id,
      kind: kind === GRAPH_NODE_TAG ? 'tag' : 'block',
      label: labels.get(slot) ?? '',
      tag: tag < 0 ? null : (held.tags[tag] ?? null),
      ...(kind === GRAPH_NODE_DAY ? { day: true as const } : {}),
      degree: degree.get(slot) ?? 0,
      x: Number.isNaN(x) ? null : x,
      y: Number.isNaN(y) ? null : y,
    })
  }
  return { nodes, edges }
}

/** A copy's records as plain values, its empty slots left out: what the window's check compares. */
export function heldRecords(held: HeldGraph): { nodes: number[][]; edges: number[][]; tags: string[] } {
  const nodes: number[][] = []
  for (let slot = 0; slot < held.nodeSlots; slot++) {
    const at = slot * GRAPH_NODE_WORDS
    if (held.nodes[at] === 0) continue
    nodes.push([slot, held.nodes[at]!, held.nodes[at + 1]!, held.places[at + 2]!, held.places[at + 3]!])
  }
  const edges: number[][] = []
  for (let slot = 0; slot < held.edgeSlots; slot++) {
    const at = slot * GRAPH_EDGE_WORDS
    if (held.edges[at + 2] === 0) continue
    edges.push([slot, held.edges[at]!, held.edges[at + 1]!, held.edges[at + 2]!])
  }
  return { nodes, edges, tags: [...held.tags] }
}
