export type GraphNodeKind = 'block' | 'tag'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  label: string
  tag: string | null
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

export interface GraphPosition {
  nodeId: string
  x: number
  y: number
}
