export type GraphNodeKind = 'block' | 'tag'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  label: string
  tag: string | null
  /** A calendar day: the card's Show days hides it with its edges. */
  day?: true
  degree: number
  x: number | null
  y: number | null
}

export type GraphEdgeKind = 'link' | 'supertag'

export interface GraphEdge {
  source: string
  target: string
  kind: GraphEdgeKind
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/**
 * Which of the blocks asked about the graph draws, and as which node: a
 * block node by its own id, a tag's block by its tag's node (`tag:<name>`)
 * while some block carries the tag, null for a block in no graph, whatever
 * the graph's switches say: "Show in graph" isn't offered for it.
 */
export interface GraphMembership {
  nodeOf: Record<string, string | null>
}

export interface GraphPosition {
  nodeId: string
  x: number
  y: number
}
