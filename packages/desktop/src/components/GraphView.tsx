import { useEffect, useMemo, useRef, useState } from 'react'
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type Simulation,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force'
import { drag as d3Drag } from 'd3-drag'
import { select } from 'd3-selection'
import { zoom as d3Zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import type { GraphData, GraphEdge, GraphNode } from '@aleph/shared'
import { useGraphData } from '../hooks/useGraphData.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import '../styles/graph.css'

type SimNode = SimulationNodeDatum & GraphNode & {
  fx?: number | null
  fy?: number | null
}

type SimEdge = SimulationLinkDatum<SimNode> & { kind: GraphEdge['kind'] }

const GRAPH_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#a855f7', '#ec4899',
]
const NEUTRAL_COLOR = '#9ca3af'
const LABEL_ZOOM_THRESHOLD = 1.2

function hashString(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function colorFor(node: GraphNode): string {
  if (node.tag) return GRAPH_COLORS[hashString(node.tag) % GRAPH_COLORS.length]!
  return NEUTRAL_COLOR
}

function nodeRadius(node: GraphNode): number {
  // Untagged blocks (rendered grey) are visually subordinate — they're
  // referenced atoms like "Berlin" rather than first-class library hubs, so
  // we shrink them so the tagged hubs read as primary.
  const isMuted = node.kind === 'block' && !node.tag
  const base = isMuted ? 3 : 6
  const factor = isMuted ? 1.5 : 3
  const cap = isMuted ? 10 : 28
  const r = base + Math.sqrt(Math.max(0, node.degree)) * factor
  return Math.min(cap, Math.max(base, r))
}

function seedPosition(id: string, w: number, h: number): { x: number; y: number } {
  const hash = hashString(id)
  const fx = ((hash & 0xffff) / 0xffff) - 0.5
  const fy = (((hash >>> 16) & 0xffff) / 0xffff) - 0.5
  return {
    x: w / 2 + fx * w * 0.6,
    y: h / 2 + fy * h * 0.6,
  }
}

interface TooltipState {
  node: GraphNode
  pageX: number
  pageY: number
}

export function GraphView() {
  const { data, loading, error } = useGraphData()
  const { navigateToBlock, navigateToTag } = useNavigationContext()
  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const zoomGroupRef = useRef<SVGGElement>(null)
  const edgesGroupRef = useRef<SVGGElement>(null)
  const nodesGroupRef = useRef<SVGGElement>(null)
  const simRef = useRef<Simulation<SimNode, SimEdge> | null>(null)
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)

  const { simNodes, simEdges } = useMemo(() => {
    if (!data) return { simNodes: [] as SimNode[], simEdges: [] as SimEdge[] }
    const w = containerRef.current?.clientWidth ?? 800
    const h = containerRef.current?.clientHeight ?? 600

    // Build adjacency so we can seed new nodes near their neighbors instead of
    // at hash-randomized positions far from where they belong. Without this,
    // a freshly-introduced node lands somewhere across the canvas and the
    // simulation — with all existing nodes pinned by their saved positions —
    // doesn't have enough alpha left to migrate it back to its cluster.
    const savedPositions = new Map<string, [number, number]>()
    for (const n of data.nodes) {
      if (n.x != null && n.y != null) savedPositions.set(n.id, [n.x, n.y])
    }
    const adjacency = new Map<string, Set<string>>()
    function link(a: string, b: string) {
      if (!adjacency.has(a)) adjacency.set(a, new Set())
      adjacency.get(a)!.add(b)
    }
    for (const e of data.edges) {
      link(e.source, e.target)
      link(e.target, e.source)
    }

    const nodes: SimNode[] = data.nodes.map(n => {
      const hasSaved = n.x != null && n.y != null
      if (hasSaved) {
        return { ...n, x: n.x!, y: n.y!, fx: n.x, fy: n.y }
      }
      // No saved position — seed at the centroid of any positioned neighbors,
      // with a tiny hash-based jitter so multiple new nodes connecting to the
      // same neighbor don't stack on top of each other.
      let sx = 0, sy = 0, count = 0
      for (const nid of adjacency.get(n.id) ?? []) {
        const pos = savedPositions.get(nid)
        if (!pos) continue
        sx += pos[0]
        sy += pos[1]
        count++
      }
      if (count > 0) {
        const h32 = hashString(n.id)
        const jx = ((h32 & 0xff) / 0xff - 0.5) * 40
        const jy = (((h32 >>> 8) & 0xff) / 0xff - 0.5) * 40
        return { ...n, x: sx / count + jx, y: sy / count + jy, fx: null, fy: null }
      }
      // No positioned neighbors at all — fall back to hash-based seed.
      const seed = seedPosition(n.id, w, h)
      return { ...n, x: seed.x, y: seed.y, fx: null, fy: null }
    })
    const edges: SimEdge[] = data.edges.map(e => ({ source: e.source, target: e.target, kind: e.kind }))
    return { simNodes: nodes, simEdges: edges }
  }, [data])

  // Build / rebuild the simulation and the SVG node/edge structure when data changes.
  // Render structure once with React; on each tick, mutate DOM attributes
  // imperatively so we don't pay React reconciliation 60×/sec.
  useEffect(() => {
    if (!data || simNodes.length === 0) return
    const edgesGroup = edgesGroupRef.current
    const nodesGroup = nodesGroupRef.current
    if (!edgesGroup || !nodesGroup) return

    const w = containerRef.current?.clientWidth ?? 800
    const h = containerRef.current?.clientHeight ?? 600

    // Build edge <line> nodes once. We keep a stable index → element map.
    const lineEls: SVGLineElement[] = []
    edgesGroup.innerHTML = ''
    for (const e of simEdges) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
      line.setAttribute('class', `graph-edge graph-edge--${e.kind}`)
      edgesGroup.appendChild(line)
      lineEls.push(line)
    }

    // Drag wiring — declared here so the per-node creation loop below can
    // attach it directly. d3-drag needs each element to have its datum bound
    // (via select(...).datum(n)) so the drag callbacks receive a real `d`.
    let dragStartX = 0
    let dragStartY = 0
    let didMove = false
    const dragBehavior = d3Drag<SVGGElement, SimNode>()
      .on('start', (event, d) => {
        dragStartX = event.x
        dragStartY = event.y
        didMove = false
        if (!event.active) simRef.current?.alphaTarget(0.15).restart()
        d.fx = d.x ?? event.x
        d.fy = d.y ?? event.y
      })
      .on('drag', (event, d) => {
        if (Math.abs(event.x - dragStartX) > 3 || Math.abs(event.y - dragStartY) > 3) {
          didMove = true
        }
        d.fx = event.x
        d.fy = event.y
      })
      .on('end', (event, d) => {
        if (!event.active) simRef.current?.alphaTarget(0)
        if (didMove) {
          d.fx = event.x
          d.fy = event.y
          void localDataService.saveGraphPositions([{ nodeId: d.id, x: event.x, y: event.y }])
        } else {
          void handleNodeClick(d)
        }
      })

    async function handleNodeClick(d: SimNode) {
      if (d.kind === 'block') {
        const ancestors = await localDataService.getBlockAncestors(d.id)
        navigateToBlock(d.id, ancestors.length > 0 ? ancestors : [d.id])
      } else if (d.kind === 'tag' && d.tag) {
        navigateToTag(d.tag)
      }
    }

    // Build node <g> elements (circle + label). Labels start hidden — toggled
    // on by the zoom handler when zoom level passes the threshold.
    const nodeEls = new Map<string, SVGGElement>()
    const labelEls = new Map<string, SVGTextElement>()
    nodesGroup.innerHTML = ''
    for (const n of simNodes) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g') as SVGGElement
      g.setAttribute('class', `graph-node graph-node--${n.kind}`)
      g.setAttribute('data-graph-node', n.id)

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      const r = nodeRadius(n)
      const c = colorFor(n)
      const isMuted = n.kind === 'block' && !n.tag
      circle.setAttribute('r', String(r))
      circle.setAttribute('fill', n.kind === 'tag' ? 'transparent' : c)
      circle.setAttribute('stroke', c)
      circle.setAttribute('stroke-width', n.kind === 'tag' ? '2.5' : '1')
      if (isMuted) circle.setAttribute('opacity', '0.55')
      g.appendChild(circle)

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text') as SVGTextElement
      text.setAttribute('class', 'graph-node-label')
      text.setAttribute('text-anchor', 'middle')
      text.setAttribute('dy', String(r + 12))
      text.setAttribute('display', 'none')
      text.textContent = n.label
      g.appendChild(text)

      g.addEventListener('pointerenter', (e) => {
        setTooltip({ node: n, pageX: (e as PointerEvent).clientX, pageY: (e as PointerEvent).clientY })
      })
      g.addEventListener('pointermove', (e) => {
        const ev = e as PointerEvent
        setTooltip(prev => prev ? { ...prev, pageX: ev.clientX, pageY: ev.clientY } : prev)
      })
      g.addEventListener('pointerleave', () => setTooltip(null))

      // Bind datum + drag at creation. Doing this here avoids a separate
      // .data() join that would fail because the imperatively-created <g>
      // has no __data__ yet — d3 would invoke the key function with `undefined`.
      select(g).datum(n).call(dragBehavior)

      nodesGroup.appendChild(g)
      nodeEls.set(n.id, g)
      labelEls.set(n.id, text)
    }

    // Track current zoom level so the tick handler can decide whether to
    // paint label elements (toggled in the zoom 'zoom' handler).
    let zoomScale = 1
    function setLabelsVisibility(scale: number) {
      const visible = scale >= LABEL_ZOOM_THRESHOLD
      const next = visible ? '' : 'none'
      for (const t of labelEls.values()) t.setAttribute('display', next)
    }

    // Attach the zoom behavior here so we can reach into the local labelEls.
    const svgEl = svgRef.current!
    const groupEl = zoomGroupRef.current!
    const svgSel = select<SVGSVGElement, unknown>(svgEl)
    const groupSel = select<SVGGElement, unknown>(groupEl)
    const zoomBehavior: ZoomBehavior<SVGSVGElement, unknown> = d3Zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 4])
      .filter(event => {
        const target = event.target as Element | null
        if (target && target.closest('[data-graph-node]')) return false
        return !event.ctrlKey && !event.button
      })
      .on('zoom', event => {
        groupSel.attr('transform', event.transform.toString())
        if (event.transform.k !== zoomScale) {
          zoomScale = event.transform.k
          setLabelsVisibility(zoomScale)
        }
      })
    svgSel.call(zoomBehavior)

    // Auto-fit the existing layout to the current viewport. Saved positions
    // were captured under whatever container size the user had at save time,
    // which may be very different from now (e.g. positions saved while the
    // graph was constrained to a narrow column, then we switched to a full-
    // window layer). Compute the bounding box of all node positions and fit
    // it into the viewport with padding.
    function computeFitTransform() {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const n of simNodes) {
        const x = n.x ?? 0, y = n.y ?? 0
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      if (!isFinite(minX)) return zoomIdentity
      const padding = 80
      const bboxW = Math.max(1, maxX - minX)
      const bboxH = Math.max(1, maxY - minY)
      const scaleX = (w - padding * 2) / bboxW
      const scaleY = (h - padding * 2) / bboxH
      const k = Math.min(2, Math.max(0.2, Math.min(scaleX, scaleY)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      const tx = w / 2 - k * cx
      const ty = h / 2 - k * cy
      return zoomIdentity.translate(tx, ty).scale(k)
    }
    const fitTransform = computeFitTransform()
    svgSel.call(zoomBehavior.transform, fitTransform)
    zoomScale = fitTransform.k
    setLabelsVisibility(zoomScale)

    const sim = forceSimulation<SimNode, SimEdge>(simNodes)
      .force('link', forceLink<SimNode, SimEdge>(simEdges)
        .id((d: SimNode) => d.id)
        .distance(70)
        .strength(0.4))
      .force('charge', forceManyBody<SimNode>().strength(-220).distanceMax(400))
      .force('center', forceCenter(w / 2, h / 2))
      .force('collide', forceCollide<SimNode>().radius(d => nodeRadius(d) + 4))
      .alphaDecay(0.06)
      .alphaMin(0.01)

    // Imperative tick: write to attributes, no React re-render. rAF batched
    // so we never paint twice in the same frame.
    let frame = 0
    function paint() {
      frame = 0
      for (let i = 0; i < simEdges.length; i++) {
        const e = simEdges[i]!
        const s = e.source as SimNode
        const t = e.target as SimNode
        const line = lineEls[i]!
        line.setAttribute('x1', String(s.x ?? 0))
        line.setAttribute('y1', String(s.y ?? 0))
        line.setAttribute('x2', String(t.x ?? 0))
        line.setAttribute('y2', String(t.y ?? 0))
      }
      for (const n of simNodes) {
        const g = nodeEls.get(n.id)
        if (g) g.setAttribute('transform', `translate(${n.x ?? 0},${n.y ?? 0})`)
      }
    }
    paint()
    sim.on('tick', () => {
      if (frame) return
      frame = requestAnimationFrame(paint)
    })

    const initiallySaved = new Set(
      data.nodes.filter(n => n.x != null && n.y != null).map(n => n.id),
    )
    sim.on('end', () => {
      const newPositions = simNodes
        .filter(n => !initiallySaved.has(n.id) && n.x != null && n.y != null)
        .map(n => ({ nodeId: n.id, x: n.x!, y: n.y! }))
      if (newPositions.length > 0) {
        void localDataService.saveGraphPositions(newPositions)
      }
    })

    simRef.current = sim
    return () => {
      sim.stop()
      simRef.current = null
      if (frame) cancelAnimationFrame(frame)
      svgSel.on('.zoom', null)
      edgesGroup.innerHTML = ''
      nodesGroup.innerHTML = ''
    }
  }, [data, simNodes, simEdges, navigateToBlock, navigateToTag])

  if (error) {
    return (
      <div className="graph-view graph-view--empty">
        <div className="graph-empty-message">Couldn't load graph: {error}</div>
      </div>
    )
  }

  if (loading && !data) {
    return <div className="graph-view graph-view--loading">Loading graph…</div>
  }

  if (data && data.nodes.length === 0) {
    return (
      <div className="graph-view graph-view--empty">
        <div className="graph-empty-message">
          No connections yet — tag or link some blocks to see them here.
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="graph-view">
      {data && (
        <div className="graph-stats">
          {data.nodes.length} nodes · {data.edges.length} edges
        </div>
      )}
      <svg ref={svgRef} className="graph-svg" width="100%" height="100%">
        <g ref={zoomGroupRef}>
          <g ref={edgesGroupRef} className="graph-edges" />
          <g ref={nodesGroupRef} className="graph-nodes" />
        </g>
      </svg>
      {tooltip && (
        <div
          className="graph-tooltip"
          style={{ left: tooltip.pageX + 14, top: tooltip.pageY + 14 }}
        >
          <div className="graph-tooltip-label">{tooltip.node.label}</div>
          {tooltip.node.kind === 'block' && tooltip.node.tag && (
            <div className="graph-tooltip-tag">#{tooltip.node.tag}</div>
          )}
          {tooltip.node.kind === 'tag' && (
            <div className="graph-tooltip-tag">supertag</div>
          )}
        </div>
      )}
    </div>
  )
}
