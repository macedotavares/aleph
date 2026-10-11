import { displayTagName, type TagColorName } from '@aleph/shared'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force'
import { drag as d3Drag } from 'd3-drag'
import { select } from 'd3-selection'
import { zoom as d3Zoom, zoomIdentity, zoomTransform, type ZoomBehavior } from 'd3-zoom'
import type { GraphData, GraphEdge, GraphNode, GraphPosition } from '@aleph/shared'
import { useGraphData } from '../hooks/useGraphData.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'
import { useTagColors } from '../hooks/useTagColors.js'
import { chromeInset } from '../lib/chrome.js'
import { tagTintVar } from '../lib/tag-tint.js'
import { farPlace, centroidOf } from '../lib/graph-far-plane.js'
import { reducesMotion } from '../lib/motion.js'
import {
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  LABEL_ASCENT_EM,
  LABEL_MIN_ZOOM,
  LABEL_GAP_EM,
  LABEL_LINE_EM,
  LABEL_REF_PX,
  labelFullZoom,
  labelOpacity,
  labelScreenPx,
  labelZooms,
  nodeScreenScale,
  wrapLabel,
  type LabelSite,
} from '../lib/graph-labels.js'
import { GraphNodePreview } from './GraphNodePreview.js'
import '../styles/graph.css'
import { Icon } from './Icon.js'
import { TagIcon } from './BulletShape.js'

type SimNode = SimulationNodeDatum & GraphNode & {
  fx?: number | null
  fy?: number | null
}

type SimEdge = SimulationLinkDatum<SimNode> & { kind: GraphEdge['kind'] }

// The semantic zoom (lib/graph-labels.ts): the camera stretches the space
// between nodes, while a node's size and its label's follow their own,
// slower curves. The zoom handler writes those sizes into a stylesheet of
// its own (`setZoom`), and each label fades in at the zoom from which it
// has room.

// How a gradient edge names its paint server. True: `--edge-stroke` holds the
// `url(#edge-gradient-N)` and the stylesheet's stroke rule reads it, the same
// seam a plain colour goes through. The verify stage checks in the packaged
// app that a `url(#…)` inside a custom property resolves against the
// document. False is the fallback: the line takes its stroke inline and a
// `graph-edge--gradient` class whose highlight rule changes only the width.
const GRADIENT_VIA_VAR: boolean = true

// The SVG elements the build effect makes, indexed as the simulation is, so
// the tint effect can decorate them without touching the simulation.
interface GraphEls {
  lineEls: SVGLineElement[]
  edgeEndpoints: Array<{ sourceId: string; targetId: string }>
  nodeEls: Map<string, SVGGElement>
  // One per edge, indexed like `lineEls`: a gradient for an edge whose ends
  // differ in colour, null for the rest. `paint()` copies each line's
  // endpoints to its gradient.
  gradientEls: (SVGLinearGradientElement | null)[]
  defs: SVGDefsElement
}

// The rest weights of a tinted node and a tinted edge stop, mixed toward the
// surface in oklab (docs/plans/tag-colours.md, "The palette"). The disc mix
// is a token on `.graph-view` (graph.css) because it differs per theme.
function discTint(tint: string): string {
  return `color-mix(in oklab, ${tint} var(--graph-disc-mix), var(--surface))`
}
function stopTint(tint: string): string {
  return `color-mix(in oklab, ${tint} 26%, var(--surface))`
}

// Tag colours (docs/plans/tag-colours.md). A block's disc fills with its
// first tag's colour, a tag's ring strokes in it, and an edge whose two ends
// differ runs a gradient between them. Everything is a custom property the
// stylesheet reads with today's colour as the fallback, so an untinted node
// or edge looks as it did. Decorates the elements the build effect made and
// never touches the simulation; idempotent, so the build effect and the
// colour effect both call it.
function applyTagTints(
  els: GraphEls,
  simNodes: readonly SimNode[],
  tagColors: ReadonlyMap<string, TagColorName>,
): void {
  const { lineEls, edgeEndpoints, nodeEls, gradientEls, defs } = els

  const tintOf = new Map<string, string>()
  for (const n of simNodes) {
    const name = n.tag ? tagColors.get(n.tag) : undefined
    if (name) tintOf.set(n.id, tagTintVar(name))
  }

  for (const n of simNodes) {
    const g = nodeEls.get(n.id)
    if (!g) continue
    const tint = tintOf.get(n.id)
    if (tint === undefined) {
      g.style.removeProperty('--node-tint')
      g.style.removeProperty('--node-tint-hi')
      continue
    }
    g.style.setProperty('--node-tint', n.kind === 'tag' ? tint : discTint(tint))
    g.style.setProperty('--node-tint-hi', tint)
  }

  for (let i = 0; i < lineEls.length; i++) {
    const line = lineEls[i]!
    const { sourceId, targetId } = edgeEndpoints[i]!
    const a = tintOf.get(sourceId) ?? null
    const b = tintOf.get(targetId) ?? null
    const dropGradient = () => {
      const grad = gradientEls[i]
      if (grad) {
        grad.remove()
        gradientEls[i] = null
      }
      line.style.removeProperty('stroke')
      line.classList.remove('graph-edge--gradient')
    }
    if (a === null && b === null) {
      dropGradient()
      line.style.removeProperty('--edge-stroke')
      line.style.removeProperty('--edge-stroke-hi')
      continue
    }
    if (a === b) {
      dropGradient()
      line.style.setProperty('--edge-stroke', stopTint(a!))
      line.style.setProperty('--edge-stroke-hi', a!)
      continue
    }
    // The ends differ. An untagged end runs from the edge's own grey and
    // lifts to the accent, as an untinted edge does.
    let grad = gradientEls[i]
    if (!grad) {
      grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient')
      grad.setAttribute('id', `edge-gradient-${i}`)
      grad.setAttribute('class', 'graph-edge-gradient')
      grad.setAttribute('gradientUnits', 'userSpaceOnUse')
      for (const attr of ['x1', 'y1', 'x2', 'y2'] as const) {
        grad.setAttribute(attr, line.getAttribute(attr) ?? '0')
      }
      const stopA = document.createElementNS('http://www.w3.org/2000/svg', 'stop')
      stopA.setAttribute('offset', '0')
      const stopB = document.createElementNS('http://www.w3.org/2000/svg', 'stop')
      stopB.setAttribute('offset', '1')
      grad.append(stopA, stopB)
      // The line may be mid-hover when a colour changes.
      grad.classList.toggle('is-highlighted', line.classList.contains('is-highlighted'))
      defs.appendChild(grad)
      gradientEls[i] = grad
    }
    grad.style.setProperty('--stop-a', a === null ? 'var(--rule-strong)' : stopTint(a))
    grad.style.setProperty('--stop-b', b === null ? 'var(--rule-strong)' : stopTint(b))
    grad.style.setProperty('--stop-a-hi', a ?? 'var(--color-accent)')
    grad.style.setProperty('--stop-b-hi', b ?? 'var(--color-accent)')
    const paintServer = `url(#edge-gradient-${i})`
    if (GRADIENT_VIA_VAR) {
      line.style.setProperty('--edge-stroke', paintServer)
      line.style.setProperty('--edge-stroke-hi', paintServer)
    } else {
      line.style.removeProperty('--edge-stroke')
      line.style.removeProperty('--edge-stroke-hi')
      line.style.stroke = paintServer
      line.classList.add('graph-edge--gradient')
    }
  }
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function nodeRadius(node: GraphNode): number {
  // Untagged blocks are visually subordinate — they're referenced atoms like
  // "Berlin" rather than first-class library hubs, so we shrink them so the
  // tagged hubs read as primary.
  const isMuted = node.kind === 'block' && !node.tag
  const base = isMuted ? 3 : 6
  const factor = isMuted ? 1.5 : 3
  const cap = isMuted ? 10 : 28
  const r = base + Math.sqrt(Math.max(0, node.degree)) * factor
  return Math.min(cap, Math.max(base, r))
}

// A character's rough width at the labels' reference size — the fallback
// measurer when a canvas context isn't available.
const AVG_LABEL_CHAR_PX = 6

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

// In-session persistence: GraphView is unmounted when the user navigates
// away from the section, so plain component state evaporates on every
// visit. We stash the panel toggles, search query, and camera transform
// at module scope so coming back to the section restores them. Cleared
// only on app restart — durable cross-session persistence (localStorage,
// SQLite) is not requested yet.
// The tuning sliders (TASKS.md, 2026-10-01): the graph's constants, exposed
// Obsidian-style while their values are being chosen, and probably removed
// once they settle. `fadeZoom` is the zoom below which no label shows; the
// rest are the simulation's forces and the drawing's sizes. The defaults are
// today's behaviour, and the values persist locally so a tuning session
// survives a relaunch.
interface GraphTuning {
  fadeZoom: number
  nodeSize: number
  linkWidth: number
  centreForce: number
  repelForce: number
  linkForce: number
  linkDistance: number
}
const DEFAULT_TUNING: GraphTuning = {
  fadeZoom: LABEL_MIN_ZOOM,
  nodeSize: 1,
  linkWidth: 1,
  centreForce: 0,
  repelForce: 7.3,
  linkForce: 0.4,
  linkDistance: 70,
}
const TUNING_KEY = 'graph-tuning'
function loadTuning(): GraphTuning {
  try {
    const raw = globalThis.localStorage?.getItem(TUNING_KEY)
    if (raw) return { ...DEFAULT_TUNING, ...(JSON.parse(raw) as Partial<GraphTuning>) }
  } catch {
    // Unreadable or unavailable; the defaults stand.
  }
  return { ...DEFAULT_TUNING }
}
// `force`: the slider changes the simulation, so moving it re-settles the
// layout live; the others change only the drawing and apply on the spot.
const TUNING_SLIDERS: Array<{ key: keyof GraphTuning; label: string; min: number; max: number; step: number; force: boolean }> = [
  { key: 'fadeZoom', label: 'Text fade threshold', min: 0.2, max: 3, step: 0.05, force: false },
  { key: 'nodeSize', label: 'Node size', min: 0.5, max: 3, step: 0.05, force: true },
  { key: 'linkWidth', label: 'Link thickness', min: 0.5, max: 3, step: 0.05, force: false },
  { key: 'centreForce', label: 'Centre force', min: 0, max: 1, step: 0.01, force: true },
  { key: 'repelForce', label: 'Repel force', min: 0, max: 20, step: 0.25, force: true },
  { key: 'linkForce', label: 'Link force', min: 0, max: 1, step: 0.01, force: true },
  { key: 'linkDistance', label: 'Link distance', min: 30, max: 400, step: 2, force: true },
]

const persistedGraphState = {
  panelOpen: true,
  // Off on first load (TASKS.md, 2026-09-30): the graph opens on the nodes
  // and their links, and the tag rings come in when asked for.
  showTags: false,
  showUntagged: true,
  alwaysShowLabels: false,
  searchQuery: '',
  camera: null as { k: number; x: number; y: number } | null,
  tuning: loadTuning(),
}

interface GraphViewProps {
  // When set, the build effect highlights the matching node and zooms the
  // viewport to fit it + its 1-hop neighbours (entered via the outliner's
  // "Show in graph" affordance). Treated as a one-shot: applied once per
  // value, then user pan/zoom or a search supersedes it.
  focusBlockId?: string | null
  /**
   * False while the view is kept mounted but another section is open
   * (App.tsx keeps the graph after its first visit, so returning shows the
   * scene as it was left). A data change that arrives while hidden defers
   * its rebuild to the next show, so a write in the outliner never pays the
   * graph's build.
   */
  shown?: boolean
}

export function GraphView({ focusBlockId = null, shown = true }: GraphViewProps = {}) {
  const { data, loading, error } = useGraphData()
  const shownRef = useRef(shown)
  shownRef.current = shown
  // Bumped when a deferred rebuild is due; the build effect depends on it.
  const [buildTick, setBuildTick] = useState(0)
  const needsBuildRef = useRef(false)
  useEffect(() => {
    if (shown && needsBuildRef.current) {
      needsBuildRef.current = false
      setBuildTick(t => t + 1)
    }
  }, [shown])
  const { jumpToBlock, navigateToTag } = useNavigationContext()
  const { bump } = useDataVersion()
  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const zoomGroupRef = useRef<SVGGElement>(null)
  // The far plane's two layers (lib/graph-far-plane.ts).
  const farDotsRef = useRef<HTMLDivElement>(null)
  const farGlowRef = useRef<HTMLDivElement>(null)
  const edgesGroupRef = useRef<SVGGElement>(null)
  const nodesGroupRef = useRef<SVGGElement>(null)
  // The hover highlight's veils and the groups its subgraph rises into
  // (`applyHover` in the build effect).
  const edgeVeilRef = useRef<SVGRectElement>(null)
  const nodeVeilRef = useRef<SVGRectElement>(null)
  const nodeSpanRef = useRef<SVGRectElement>(null)
  const raisedSpanRef = useRef<SVGRectElement>(null)
  const raisedEdgesRef = useRef<SVGGElement>(null)
  const raisedNodesRef = useRef<SVGGElement>(null)
  const simRef = useRef<Simulation<SimNode, SimEdge> | null>(null)
  // Imperative hook the build effect populates so the panel can call
  // "Zoom to fit" without forcing the whole effect to re-run.
  const fitToViewportRef = useRef<(() => void) | null>(null)
  // Imperative APIs exported by the build effect: apply focus highlight +
  // neighborhood zoom; apply search highlight + fit-to-matches. Set inside
  // the build effect, called from outer effects keyed on the relevant state.
  const applyFocusRef = useRef<((id: string | null) => void) | null>(null)
  const applySearchRef = useRef<((ids: Set<string>) => void) | null>(null)
  // Places the labels again, for a switch that shows or hides nodes: a
  // hidden node makes no room and takes none.
  const placeLabelsRef = useRef<(() => void) | null>(null)
  // The elements the build effect made, for the tint effect below. Null
  // between builds.
  const graphElsRef = useRef<GraphEls | null>(null)
  const { byName: tagColors } = useTagColors()
  // The latest map, for the build effect: it tints what it makes without
  // depending on the map, which would rebuild the simulation on a colour
  // change.
  const tagColorsRef = useRef(tagColors)
  useEffect(() => {
    tagColorsRef.current = tagColors
  }, [tagColors])
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  // The tooltip's position while it's up is a raw pointermove — possibly
  // hundreds of events/sec — and re-rendering the whole GraphView for each
  // one is what made hover glitch and flicker (TASKS.md, 2026-09-30).
  // `tooltip` state only carries *content* and the position it mounted at;
  // every move after that writes straight to this ref's element, the same
  // "imperative tick" the simulation already uses below.
  const tooltipElRef = useRef<HTMLDivElement>(null)
  const moveTooltip = useCallback((x: number, y: number) => {
    const el = tooltipElRef.current
    if (!el) return
    el.style.left = `${x + 14}px`
    el.style.top = `${y + 14}px`
  }, [])
  // Opening a node from the graph is a jump: the node where it lives, with
  // no path (docs/plans/library-out-of-paths.md, §1). A value with no place
  // of its own opens under the block that holds it.
  const openBlock = useCallback((id: string) => {
    void jumpToBlock(id, 'graph-node')
  }, [jumpToBlock])
  // Alt+hover preview of a block node's first level (GraphNodePreview). It
  // stays up while the pointer is on the node or on the preview itself, so
  // the user can let go of Alt and move into it.
  const [preview, setPreview] = useState<{ blockId: string; x: number; y: number } | null>(null)
  const previewHideTimer = useRef<number | null>(null)
  const cancelPreviewHide = useCallback(() => {
    if (previewHideTimer.current !== null) {
      window.clearTimeout(previewHideTimer.current)
      previewHideTimer.current = null
    }
  }, [])
  const schedulePreviewHide = useCallback(() => {
    cancelPreviewHide()
    previewHideTimer.current = window.setTimeout(() => {
      previewHideTimer.current = null
      setPreview(null)
    }, 250)
  }, [cancelPreviewHide])
  const showPreview = useCallback((blockId: string, x: number, y: number) => {
    cancelPreviewHide()
    setTooltip(null)
    setPreview(prev => (prev?.blockId === blockId ? prev : { blockId, x, y }))
  }, [cancelPreviewHide])
  useEffect(() => {
    if (preview === null) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreview(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])
  useEffect(() => cancelPreviewHide, [cancelPreviewHide])
  const [panelOpen, setPanelOpen] = useState(() => persistedGraphState.panelOpen)
  const [showTags, setShowTags] = useState(() => persistedGraphState.showTags)
  const [showUntagged, setShowUntagged] = useState(() => persistedGraphState.showUntagged)
  const [alwaysShowLabels, setAlwaysShowLabels] = useState(() => persistedGraphState.alwaysShowLabels)
  const [searchQuery, setSearchQuery] = useState(() => persistedGraphState.searchQuery)
  // The tuning sliders and the Animate toggle (module comment above). The
  // build effect reads the values through the ref and exposes the two
  // imperative appliers.
  const [tuning, setTuning] = useState<GraphTuning>(() => persistedGraphState.tuning)
  const tuningRef = useRef(tuning)
  // True while the change being applied came from a force slider, so the
  // layout re-settles under it live.
  const forceTuneRef = useRef(false)
  const applyTuningRef = useRef<((live?: boolean) => void) | null>(null)
  // Re-arranges the layout for a flipped switch (set by the build effect).
  const reflowRef = useRef<(() => void) | null>(null)
  const reflowOnToggle = useRef(false)
  // The switches, for the build effect's label placement, which runs
  // outside React.
  const visibilityRef = useRef({ showTags, showUntagged })

  // Mirror panel state into the module-level cache so the next mount of
  // this component restores what the user left behind. Camera transform
  // is mirrored from inside the d3-zoom handler in the build effect.
  useEffect(() => { persistedGraphState.panelOpen = panelOpen }, [panelOpen])
  useEffect(() => { persistedGraphState.showTags = showTags }, [showTags])
  useEffect(() => { persistedGraphState.showUntagged = showUntagged }, [showUntagged])
  useEffect(() => { persistedGraphState.alwaysShowLabels = alwaysShowLabels }, [alwaysShowLabels])
  useEffect(() => { persistedGraphState.searchQuery = searchQuery }, [searchQuery])

  // Toggle container classes instead of re-running the build effect — the
  // simulation is expensive to rebuild and CSS-based hiding is instant. On
  // `data` too: the container mounts only once the graph has loaded, so a
  // toggle already off when the view opens (Show tags, the first time)
  // found no element to mark on its own change.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    el.classList.toggle('graph-view--hide-tags', !showTags)
    el.classList.toggle('graph-view--hide-untagged', !showUntagged)
    el.classList.toggle('graph-view--always-labels', alwaysShowLabels)
  }, [showTags, showUntagged, alwaysShowLabels, data])
  useEffect(() => {
    visibilityRef.current = { showTags, showUntagged }
    placeLabelsRef.current?.()
    // Only a switch the user flipped re-arranges; "Show in graph" turning
    // one on quietly must not re-lay the graph out under them.
    if (reflowOnToggle.current) {
      reflowOnToggle.current = false
      reflowRef.current?.()
    }
  }, [showTags, showUntagged])
  useEffect(() => {
    tuningRef.current = tuning
    persistedGraphState.tuning = tuning
    try {
      localStorage.setItem(TUNING_KEY, JSON.stringify(tuning))
    } catch {
      // Nowhere to keep it; the session still has the values.
    }
    applyTuningRef.current?.(forceTuneRef.current)
    forceTuneRef.current = false
  }, [tuning])

  const handleResetLayout = async () => {
    // One undo step: the layout it clears comes back.
    const before = await localDataService.getGraphPositions()
    await localDataService.clearGraphPositions()
    historyStore.run({ kind: 'graphPositions', before, after: null })
    bump(['graph'])
  }
  const handleZoomToFit = () => {
    fitToViewportRef.current?.()
  }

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

  // In-graph search runs locally over the already-loaded sim nodes. Doing
  // it client-side avoids the global FTS endpoint's LIMIT 20 cap (which
  // intentionally exists for the Cmd+F palette) and matches every node
  // whose label contains the query — including tag nodes by tag name. It
  // skips what the switches hide: a hidden node would take the camera to
  // nothing.
  const searchMatches = useMemo<Set<string>>(() => {
    const q = searchQuery.trim().toLowerCase()
    if (q.length === 0) return new Set()
    const hidden = (n: SimNode): boolean =>
      (!showTags && n.kind === 'tag') ||
      (!showUntagged && n.kind === 'block' && !n.tag)
    const out = new Set<string>()
    for (const n of simNodes) {
      if (hidden(n)) continue
      if (n.label.toLowerCase().includes(q)) {
        out.add(n.id)
        continue
      }
      if (n.kind === 'tag' && n.tag && n.tag.toLowerCase().includes(q)) {
        out.add(n.id)
      }
    }
    return out
  }, [searchQuery, simNodes, showTags, showUntagged])

  // Build / rebuild the simulation and the SVG node/edge structure when data changes.
  // Render structure once with React; on each tick, mutate DOM attributes
  // imperatively so we don't pay React reconciliation 60×/sec.
  useEffect(() => {
    if (!data || simNodes.length === 0) return
    // Hidden, the scene stands as it is; the rebuild runs at the next show.
    if (!shownRef.current) {
      needsBuildRef.current = true
      return
    }
    const edgesGroup = edgesGroupRef.current
    const nodesGroup = nodesGroupRef.current
    const edgeVeil = edgeVeilRef.current
    const nodeVeil = nodeVeilRef.current
    const raisedEdges = raisedEdgesRef.current
    const raisedNodes = raisedNodesRef.current
    const zoomGroup = zoomGroupRef.current
    const nodeSpan = nodeSpanRef.current
    const raisedSpan = raisedSpanRef.current
    if (!edgesGroup || !nodesGroup || !edgeVeil || !nodeVeil || !raisedEdges || !raisedNodes || !zoomGroup || !nodeSpan || !raisedSpan) return

    const w = containerRef.current?.clientWidth ?? 800
    const h = containerRef.current?.clientHeight ?? 600

    // Build edge <line> nodes once. We keep a stable index → element map.
    // We also capture each edge's endpoint IDs now, while simEdges still hold
    // string IDs — d3-force replaces them with SimNode objects once the
    // simulation starts, so reading IDs later requires a typecheck.
    const lineEls: SVGLineElement[] = []
    const gradientEls: (SVGLinearGradientElement | null)[] = []
    const edgeEndpoints: Array<{ sourceId: string; targetId: string }> = []
    const adjacency = new Map<string, Set<string>>()
    function linkAdjacency(a: string, b: string) {
      if (!adjacency.has(a)) adjacency.set(a, new Set())
      adjacency.get(a)!.add(b)
    }
    const simNodesById = new Map<string, SimNode>()
    for (const n of simNodes) simNodesById.set(n.id, n)
    // Edges that touch an untagged block get a marker class so the
    // "Show untagged" toggle can hide them via CSS without re-running the sim.
    const mutedIds = new Set<string>()
    for (const n of simNodes) {
      if (n.kind === 'block' && !n.tag) mutedIds.add(n.id)
    }
    // What the switches hide, for the forces and the drag: a hidden node
    // holds its spot, pinned, and exerts nothing (applyVisibilityToForces).
    function isHidden(n: SimNode): boolean {
      const { showTags, showUntagged } = visibilityRef.current
      return (!showTags && n.kind === 'tag') || (!showUntagged && n.kind === 'block' && !n.tag)
    }

    edgesGroup.innerHTML = ''
    raisedEdges.innerHTML = ''
    raisedNodes.innerHTML = ''
    // The edge gradients live here, so the wipe above takes them too. Where
    // they sit changes nothing: a gradient in user space takes the
    // referencing line's, the zoom group's transform included.
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
    edgesGroup.appendChild(defs)
    for (const e of simEdges) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
      const sourceId = typeof e.source === 'string' ? e.source : (e.source as SimNode).id
      const targetId = typeof e.target === 'string' ? e.target : (e.target as SimNode).id
      const classes = ['graph-edge', `graph-edge--${e.kind}`]
      if (mutedIds.has(sourceId) || mutedIds.has(targetId)) classes.push('graph-edge--muted')
      line.setAttribute('class', classes.join(' '))
      edgesGroup.appendChild(line)
      lineEls.push(line)
      gradientEls.push(null)
      edgeEndpoints.push({ sourceId, targetId })
      linkAdjacency(sourceId, targetId)
      linkAdjacency(targetId, sourceId)
    }

    // Drag wiring — declared here so the per-node creation loop below can
    // attach it directly. d3-drag needs each element to have its datum bound
    // (via select(...).datum(n)) so the drag callbacks receive a real `d`.
    let dragStartX = 0
    let dragStartY = 0
    let didMove = false
    // The node under a press, from mousedown to release. The node follows the
    // pointer a frame behind, so a fast drag slips off it, and the first move
    // can leave it before the drag is even recognised: pointerleave and
    // pointerenter fired over and over, and the tooltip flashed while the
    // node dropped to its inactive colour and back. While this is set the
    // hover handlers stand down; once the press moves, the node keeps its
    // highlight and the tooltip stays away.
    let draggingId: string | null = null
    /** The layout before the drag under way, read for its undo step. */
    let layoutBefore: Promise<GraphPosition[]> | null = null

    // Dragging a node (TASKS.md, 2026-10-01). The simulation runs, so the
    // drag reaches past the node itself: its links tug the neighbours,
    // collision shoves whatever it passes over — a node can never come to
    // rest on top of another — and they pass it on through their own links.
    // What keeps it calm, where a drag once sent nodes flying without the
    // pointer even moving: nothing happens until the press moves, the
    // collision radius is the disc plus a hair (labels make their own room
    // by zoom now, so the layout no longer reserves it), no velocity is
    // injected, and the drag loosens only its own neighbourhood: a
    // neighbour is nearly free, a neighbour's neighbour anchored softly to
    // where it stood, and the rest of the graph stays pinned — anchoring it
    // instead let one drag slide the whole cloud ~14 units on showoff.org,
    // and the layout is the user's to keep. A pinned node the drag comes
    // near unpins on proximity, so collision can push it out from under.
    // On release the simulation cools, everything re-pins where it settled,
    // and what moved is saved.
    const ANCHOR_BY_HOP = [0, 0.1, 0.8] as const
    const ANCHOR_FAR = 2.2
    const ANCHOR_LOOSENED = 0.8
    const anchorX = new Float64Array(simNodes.length)
    const anchorY = new Float64Array(simNodes.length)
    const anchorK = new Float64Array(simNodes.length)
    const indexOf = new Map<string, number>()
    simNodes.forEach((n, i) => indexOf.set(n.id, i))
    let anchorsOn = false
    function snapshotPositions() {
      for (let i = 0; i < simNodes.length; i++) {
        anchorX[i] = simNodes[i]!.x ?? 0
        anchorY[i] = simNodes[i]!.y ?? 0
      }
    }
    // Marks the drag's neighbourhood in `anchorK` and unpins it; the rest
    // keeps ANCHOR_FAR, which here means "left pinned".
    function loosenNeighbourhood(from: SimNode) {
      anchorK.fill(ANCHOR_FAR)
      let ring = [from.id]
      anchorK[indexOf.get(from.id)!] = ANCHOR_BY_HOP[0]
      for (let hop = 1; hop < ANCHOR_BY_HOP.length; hop++) {
        const next: string[] = []
        for (const id of ring) {
          for (const nid of adjacency.get(id) ?? []) {
            const i = indexOf.get(nid)
            if (i === undefined || anchorK[i] !== ANCHOR_FAR) continue
            anchorK[i] = ANCHOR_BY_HOP[hop]!
            next.push(nid)
            const n = simNodes[i]!
            if (isHidden(n)) continue
            n.fx = null
            n.fy = null
          }
        }
        ring = next
      }
    }
    // Unpins what the drag comes near, anchored where it stood, so the
    // dragged node ploughs through instead of sliding under.
    function loosenNear(d: SimNode, x: number, y: number) {
      const reach = (nodeRadius(d) + 34) * tuningRef.current.nodeSize
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        if (n === d || n.fx == null || isHidden(n)) continue
        const dx = (n.x ?? 0) - x
        const dy = (n.y ?? 0) - y
        if (dx * dx + dy * dy > reach * reach) continue
        anchorK[i] = ANCHOR_LOOSENED
        n.fx = null
        n.fy = null
      }
    }
    function anchorForce(alpha: number) {
      if (!anchorsOn) return
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        if (n.fx != null) continue
        n.vx = (n.vx ?? 0) + (anchorX[i]! - (n.x ?? 0)) * anchorK[i]! * alpha
        n.vy = (n.vy ?? 0) + (anchorY[i]! - (n.y ?? 0)) * anchorK[i]! * alpha
      }
    }
    // Set while anything has the nodes unpinned — a drag, a flipped switch,
    // a force slider: the simulation's 'end' then re-pins everything and
    // saves what moved off its snapshot.
    let repinOnEnd = false
    const dragBehavior = d3Drag<SVGGElement, SimNode>()
      .on('start', (event, d) => {
        dragStartX = event.x
        dragStartY = event.y
        didMove = false
        draggingId = d.id
      })
      .on('drag', (event, d) => {
        if (!didMove && (Math.abs(event.x - dragStartX) > 3 || Math.abs(event.y - dragStartY) > 3)) {
          didMove = true
          setTooltip(null)
          applyHover(d.id)
          // Mid-reflow (a switch or slider still settling) the visible
          // nodes are already unpinned and free; from rest, only the
          // neighbourhood loosens, anchored.
          // The layout as it stood, for the drag's undo step: asked before
          // the drag's own save, so it answers first.
          layoutBefore = localDataService.getGraphPositions()
          if (!repinOnEnd) {
            snapshotPositions()
            loosenNeighbourhood(d)
            anchorsOn = true
          }
          d.fx = d.x ?? event.x
          d.fy = d.y ?? event.y
          simRef.current?.alphaTarget(0.3).restart()
        }
        if (!didMove) return
        d.fx = event.x
        d.fy = event.y
        if (anchorsOn) loosenNear(d, event.x, event.y)
      })
      .on('end', (event, d) => {
        draggingId = null
        if (didMove) {
          // The pointer is on the node it let go of.
          const src = event.sourceEvent as MouseEvent | undefined
          if (src) {
            hovered = { node: d, x: src.clientX, y: src.clientY, previewing: false }
            setTooltip({ node: d, pageX: src.clientX, pageY: src.clientY })
          }
          applyHover(d.id)
          d.fx = event.x
          d.fy = event.y
          // The dragged node is saved now; the rest save where they settle.
          void localDataService.saveGraphPositions([{ nodeId: d.id, x: event.x, y: event.y }])
          // One undo step puts the layout back as it was before the drag.
          const asked = layoutBefore
          layoutBefore = null
          if (asked !== null) {
            void asked.then((before) => historyStore.run({ kind: 'graphPositions', before, after: null }))
          }
          repinOnEnd = true
          simRef.current?.alphaTarget(0)
        } else {
          handleNodeClick(d)
        }
      })

    // Click vs. double-click on a node: single click "sticks" the highlight,
    // double click hoists into the node. d3-drag swallows the synthetic
    // click event, so we can't rely on the browser's native dblclick — we
    // disambiguate by deferring the single-click action ~220ms and
    // cancelling it if a second click on the same node lands first.
    let selectedId: string | null = null
    let pendingClick: { id: string; timer: number } | null = null
    const DOUBLE_CLICK_MS = 220

    function clearPendingClick() {
      if (pendingClick) {
        clearTimeout(pendingClick.timer)
        pendingClick = null
      }
    }

    async function navigateNode(d: SimNode) {
      if (d.kind === 'block') {
        await openBlock(d.id)
      } else if (d.kind === 'tag' && d.tag) {
        navigateToTag(d.tag)
      }
    }

    function handleNodeClick(d: SimNode) {
      if (pendingClick && pendingClick.id === d.id) {
        clearPendingClick()
        void navigateNode(d)
        return
      }
      clearPendingClick()
      const id = d.id
      const timer = window.setTimeout(() => {
        pendingClick = null
        selectedId = id
        applyHover(id)
      }, DOUBLE_CLICK_MS)
      pendingClick = { id, timer }
    }

    // Build node <g> elements (circle + label).
    const nodeEls = new Map<string, SVGGElement>()
    nodesGroup.innerHTML = ''

    // Each label wraps onto at most two lines, and the placement below
    // needs its widest line. Measured once, at LABEL_REF_PX: a label's width
    // scales with its font size, and the font size is all the zoom changes.
    const measureCtx = document.createElement('canvas').getContext('2d')
    const labelFamily = getComputedStyle(nodesGroup).fontFamily
    const boldWeight = getComputedStyle(document.documentElement).getPropertyValue('--weight-semibold').trim() || '600'
    function measurer(bold: boolean): (s: string) => number {
      if (!measureCtx) return s => s.length * AVG_LABEL_CHAR_PX
      const font = `${bold ? boldWeight : 'normal'} ${LABEL_REF_PX}px ${labelFamily}`
      return s => {
        measureCtx.font = font
        return measureCtx.measureText(s).width
      }
    }
    const measureLabel = measurer(false)
    const measureTagLabel = measurer(true)
    const nodeRadii: number[] = []
    const labelWidths: number[] = []
    const labelLineCounts: number[] = []
    const labelEls: SVGTextElement[] = []

    // The hover highlight (graph.css, "The hover highlight"). The hovered
    // node, its neighbours and the edges between them rise above two veils
    // in the canvas colour, and the veils fade in over the rest of the
    // graph: two elements fade, whatever the graph's size, and what rose
    // fades into its highlight colours on top. A raised element leaves a
    // placeholder behind and goes back to it, so the paint order comes back
    // as it was. A gradient edge's stops switch on the same classes as its
    // line: the gradient sits in <defs> and can't read the line's.
    let litNodes = new Set<string>()
    let litEdges = new Set<number>()
    const raised = new Map<Element, Comment>()
    function raise(el: Element, into: SVGGElement): boolean {
      if (raised.has(el)) return false
      const mark = document.createComment('')
      el.replaceWith(mark)
      into.appendChild(el)
      raised.set(el, mark)
      return true
    }
    function lower(el: Element) {
      const mark = raised.get(el)
      if (!mark) return
      mark.replaceWith(el)
      raised.delete(el)
    }
    function coverGraph() {
      // The veils dim what is on SCREEN, so they cover the viewport and no
      // more — in world coordinates, through the camera. They used to span
      // the whole layout, and zoomed in that translucent quad grew to
      // hundreds of thousands of screen pixels: past the GPU's precision,
      // its triangulation seams showed as faint geometric shapes behind the
      // graph while a hover was up (TASKS.md, 2026-10-01, screenshots). The
      // zoom handler refreshes this while a dim is active, so the veil
      // follows the camera. The spans (graph.css) take the same rect.
      const t = zoomTransform(svgEl)
      const vw = containerRef.current?.clientWidth ?? 800
      const vh = containerRef.current?.clientHeight ?? 600
      const margin = 64 / t.k
      const x = (0 - t.x) / t.k - margin
      const y = (0 - t.y) / t.k - margin
      const w = vw / t.k + 2 * margin
      const h = vh / t.k + 2 * margin
      for (const veil of [edgeVeil!, nodeVeil!, nodeSpan!, raisedSpan!]) {
        veil.setAttribute('x', String(x))
        veil.setAttribute('y', String(y))
        veil.setAttribute('width', String(w))
        veil.setAttribute('height', String(h))
      }
    }
    function applyHover(hoveredId: string | null) {
      cancelHover()
      const nodes = new Set<string>()
      const edges = new Set<number>()
      if (hoveredId !== null) {
        nodes.add(hoveredId)
        for (const nid of adjacency.get(hoveredId) ?? []) nodes.add(nid)
        for (let i = 0; i < edgeEndpoints.length; i++) {
          const { sourceId, targetId } = edgeEndpoints[i]!
          if (sourceId === hoveredId || targetId === hoveredId) edges.add(i)
        }
      }
      // Leaving the highlight for another node's, an element goes under the
      // veil at once, in its rest colour; leaving it for none, it fades back
      // to that colour above the veil, and goes under once the veil is gone.
      for (const id of litNodes) {
        if (nodes.has(id)) continue
        const g = nodeEls.get(id)!
        g.classList.remove('is-highlighted')
        if (hoveredId !== null) lower(g)
      }
      for (const i of litEdges) {
        if (edges.has(i)) continue
        lineEls[i]!.classList.remove('is-highlighted')
        gradientEls[i]?.classList.remove('is-highlighted')
        if (hoveredId !== null) {
          lower(lineEls[i]!)
          gradientEls[i]?.classList.remove('is-raised')
        }
      }
      // What joins the highlight rises at its rest colour, and takes the
      // highlight's in a style change of its own: a moved element starts
      // with no style to fade from, so the read in between gives it one.
      let rose = false
      for (const i of edges) {
        if (!raise(lineEls[i]!, raisedEdges!)) continue
        gradientEls[i]?.classList.add('is-raised')
        rose = true
      }
      for (const id of nodes) {
        if (raise(nodeEls.get(id)!, raisedNodes!)) rose = true
      }
      if (rose) void getComputedStyle(raisedNodes!).opacity
      for (const i of edges) {
        lineEls[i]!.classList.add('is-highlighted')
        gradientEls[i]?.classList.add('is-highlighted')
      }
      for (const id of nodes) nodeEls.get(id)!.classList.add('is-highlighted')
      litNodes = nodes
      litEdges = edges
      const dim = hoveredId !== null
      if (dim && !zoomGroup!.classList.contains('graph-zoom-group--dimmed')) coverGraph()
      zoomGroup!.classList.toggle('graph-zoom-group--dimmed', dim)
    }
    // Once the veils have faded out, what rose goes back where it was.
    function onVeilFaded() {
      if (zoomGroup!.classList.contains('graph-zoom-group--dimmed')) return
      for (const el of [...raised.keys()]) lower(el)
      for (const grad of gradientEls) grad?.classList.remove('is-raised')
    }
    nodeVeil.addEventListener('transitionend', onVeilFaded)
    // The highlight waits for the pointer to settle on a node, so a sweep
    // across the graph doesn't light up every node it passes, and the
    // tooltip comes with it, unless the Alt preview is up. Leaving waits
    // a little less, so a pointer on its way to the next node doesn't lift
    // the veils and drop them again in between.
    const HOVER_DELAY_MS = 120
    const LEAVE_DELAY_MS = 80
    let hoverTimer = 0
    function cancelHover() {
      if (hoverTimer !== 0) window.clearTimeout(hoverTimer)
      hoverTimer = 0
    }
    function hoverSoon(id: string | null, delay: number) {
      cancelHover()
      hoverTimer = window.setTimeout(() => {
        hoverTimer = 0
        applyHover(id)
        if (id === null || hovered?.node.id !== id || hovered.previewing || draggingId !== null) return
        setTooltip({ node: hovered.node, pageX: hovered.x, pageY: hovered.y })
      }, delay)
    }
    // The node under the pointer, so pressing Alt while already hovering
    // opens the preview without having to move, and whether it has.
    let hovered: { node: SimNode; x: number; y: number; previewing: boolean } | null = null
    function onAltDown(e: KeyboardEvent) {
      // A hover can go stale when the view hides under the pointer: no
      // pointerleave fires, and Alt elsewhere must not open a preview here.
      if (!shownRef.current) return
      if (e.key !== 'Alt' || hovered === null || hovered.node.kind !== 'block') return
      hovered.previewing = true
      showPreview(hovered.node.id, hovered.x, hovered.y)
    }
    window.addEventListener('keydown', onAltDown)
    for (const n of simNodes) {
      const isMuted = n.kind === 'block' && !n.tag
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g') as SVGGElement
      const classes = ['graph-node', `graph-node--${n.kind}`]
      if (isMuted) classes.push('graph-node--muted')
      g.setAttribute('class', classes.join(' '))
      g.setAttribute('data-graph-node', n.id)

      // The node's body: its disc and its label, which the zoom scales
      // around the node's centre by the node curve (`setZoom` below).
      const body = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      body.setAttribute('class', 'graph-node-body')
      g.appendChild(body)

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      const r = nodeRadius(n)
      circle.setAttribute('r', String(r))
      body.appendChild(circle)

      // Hangs from the disc's bottom edge, one line per <tspan>. The zoom
      // sets its size; the ems here follow it.
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text') as SVGTextElement
      text.setAttribute('class', 'graph-node-label')
      text.setAttribute('text-anchor', 'middle')
      text.setAttribute('y', String(r))
      const measure = n.kind === 'tag' ? measureTagLabel : measureLabel
      const lines = wrapLabel(n.label, measure)
      lines.forEach((line, li) => {
        const tspan = document.createElementNS('http://www.w3.org/2000/svg', 'tspan')
        tspan.setAttribute('x', '0')
        tspan.setAttribute('dy', `${li === 0 ? LABEL_GAP_EM + LABEL_ASCENT_EM : LABEL_LINE_EM}em`)
        tspan.textContent = line
        text.appendChild(tspan)
      })
      body.appendChild(text)
      nodeRadii.push(r)
      labelWidths.push(Math.max(...lines.map(measure)))
      labelLineCounts.push(lines.length)
      labelEls.push(text)

      g.addEventListener('pointerenter', (e) => {
        if (draggingId !== null) return
        const ev = e as PointerEvent
        const previewing = ev.altKey && n.kind === 'block'
        hovered = { node: n, x: ev.clientX, y: ev.clientY, previewing }
        hoverSoon(n.id, HOVER_DELAY_MS)
        if (previewing) showPreview(n.id, ev.clientX, ev.clientY)
      })
      g.addEventListener('pointermove', (e) => {
        if (draggingId !== null) return
        const ev = e as PointerEvent
        if (hovered) hovered = { ...hovered, x: ev.clientX, y: ev.clientY }
        if (ev.altKey && n.kind === 'block') {
          if (hovered) hovered.previewing = true
          showPreview(n.id, ev.clientX, ev.clientY)
          return
        }
        moveTooltip(ev.clientX, ev.clientY)
      })
      g.addEventListener('pointerleave', () => {
        if (draggingId !== null) return
        hovered = null
        setTooltip(null)
        schedulePreviewHide()
        hoverSoon(selectedId, LEAVE_DELAY_MS)
      })

      // Bind datum + drag at creation. Doing this here avoids a separate
      // .data() join that would fail because the imperatively-created <g>
      // has no __data__ yet — d3 would invoke the key function with `undefined`.
      select(g).datum(n).call(dragBehavior)

      nodesGroup.appendChild(g)
      nodeEls.set(n.id, g)
    }
    graphElsRef.current = { lineEls, edgeEndpoints, nodeEls, gradientEls, defs }
    applyTagTints(graphElsRef.current, simNodes, tagColorsRef.current)

    // Where each label shows (lib/graph-labels.ts): the zoom from which it
    // has room, per node in simNodes order, Infinity for a hidden node. Each
    // label's opacity is written as the zoom crosses it, in steps of 5%: a
    // label in the middle of its fade carries it inline, one fully in
    // carries none, and one with no room yet leaves the layout
    // (`graph-node-label--off`), so a zoom frame never lays it out. Zoomed
    // out, that is most of them.
    const labelZoom = new Float64Array(simNodes.length).fill(Infinity)
    const labelShown = new Float32Array(simNodes.length).fill(1)
    function showLabelsAt(k: number) {
      for (let i = 0; i < simNodes.length; i++) {
        const o = Math.round(labelOpacity(k, labelZoom[i]!, tuningRef.current.fadeZoom) * 20) / 20
        const was = labelShown[i]!
        if (o === was) continue
        labelShown[i] = o
        const el = labelEls[i]!
        if (o === 0) el.classList.add('graph-node-label--off')
        else if (was === 0) el.classList.remove('graph-node-label--off')
        if (o > 0 && o < 1) el.style.opacity = String(o)
        else el.style.removeProperty('opacity')
      }
    }

    // The zoom's sizes, in a stylesheet of the graph's own: a rule for the
    // node bodies, one for the labels, three for the edges. A custom property
    // on the zoom group would reach them through the cascade, but changing
    // one there restyles all ~11,000 elements under it on every zoom frame
    // (15ms a frame on showoff.org); a changed rule restyles only what it
    // matches.
    const zoomSheet = new CSSStyleSheet()
    zoomSheet.replaceSync(
      '.graph-node-body {} .graph-node-label {} .graph-edge {} .graph-edge.is-highlighted {} .graph-edge--supertag {}',
    )
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, zoomSheet]
    const [bodyRule, labelRule, edgeRule, edgeHighlightRule, dashRule] = Array.from(zoomSheet.cssRules) as CSSStyleRule[]
    let zoomScale = 1
    // The node "Show in graph" keeps in the middle while the layout settles
    // (`centerOn`); a pan or a zoom of the user's lets go of it.
    let followId: string | null = null
    function setZoom(k: number) {
      // A world length the camera brings to the node curve's size on
      // screen, with the tuning sliders' size multipliers on top.
      const { nodeSize, linkWidth } = tuningRef.current
      const s = nodeScreenScale(k)
      const unit = s / k
      bodyRule!.style.setProperty('transform', `scale(${unit * nodeSize})`)
      // Inside the body, so its own scale and the camera's bring it to
      // 11-14px on screen.
      labelRule!.style.setProperty('font-size', `${labelScreenPx(k) / (s * nodeSize)}px`)
      edgeRule!.style.setProperty('stroke-width', `${unit * linkWidth}px`)
      edgeHighlightRule!.style.setProperty('stroke-width', `${2 * unit * linkWidth}px`)
      dashRule!.style.setProperty('stroke-dasharray', `${3 * unit} ${3 * unit}`)
      showLabelsAt(k)
    }

    // Place the labels against the nodes' current positions and what the
    // switches show. The most connected node's label comes first.
    let lastPlaced = 0
    function placeLabels() {
      lastPlaced = performance.now()
      const { showTags, showUntagged } = visibilityRef.current
      const visible: number[] = []
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        if (!showTags && n.kind === 'tag') continue
        if (!showUntagged && n.kind === 'block' && !n.tag) continue
        visible.push(i)
      }
      visible.sort((a, b) => nodeRadii[b]! - nodeRadii[a]! || a - b)
      const sites: LabelSite[] = visible.map(i => ({
        x: simNodes[i]!.x ?? 0,
        y: simNodes[i]!.y ?? 0,
        r: nodeRadii[i]! * tuningRef.current.nodeSize,
        width: labelWidths[i]!,
        lines: labelLineCounts[i]!,
      }))
      const zooms = labelZooms(sites)
      labelZoom.fill(Infinity)
      visible.forEach((i, vi) => { labelZoom[i] = zooms[vi]! })
      showLabelsAt(zoomScale)
    }
    placeLabelsRef.current = placeLabels

    const svgEl = svgRef.current!
    const groupEl = zoomGroupRef.current!
    // The far plane (lib/graph-far-plane.ts, design-system D84): placed by
    // transform from the camera and the graph's centre of mass, on every
    // camera frame, layout frame and resize.
    let farCamera = { k: 1, x: 0, y: 0 }
    let farCentroid: { x: number; y: number } | null = centroidOf(simNodes)
    const paintFarPlane = () => {
      const dots = farDotsRef.current
      const glow = farGlowRef.current
      const box = containerRef.current
      if (!dots || !glow || !box) return
      const place = farPlace(farCamera, farCentroid, { width: box.clientWidth, height: box.clientHeight }, reducesMotion())
      dots.style.transform = `translate3d(${place.dots.x}px, ${place.dots.y}px, 0) scale(${place.dots.scale})`
      glow.style.transform = `translate3d(${place.glow.x}px, ${place.glow.y}px, 0) scale(${place.glow.scale}) translate(-50%, -50%)`
    }
    window.addEventListener('resize', paintFarPlane)
    const svgSel = select<SVGSVGElement, unknown>(svgEl)
    const groupSel = select<SVGGElement, unknown>(groupEl)
    // A pan moves the graph as one picture: while the camera moves and its
    // scale holds, the zoom group is a compositor layer of its own
    // (graph.css), so a pan frame moves pixels already drawn. Drawn afresh,
    // the 1,720 edges of showoff.org took the GPU 35-90ms a frame, and
    // panning stuttered the more of the graph was on screen. The layer goes
    // when the pan stops or the scale changes: a zoom frame redraws the
    // graph anyway, and redrawing a layer larger than the screen doubled
    // its cost.
    let panLayerTimer = 0
    function holdPanLayer() {
      if (panLayerTimer === 0) groupEl.classList.add('graph-zoom-group--panning')
      else window.clearTimeout(panLayerTimer)
      panLayerTimer = window.setTimeout(dropPanLayer, 300)
    }
    function dropPanLayer() {
      if (panLayerTimer === 0) return
      window.clearTimeout(panLayerTimer)
      panLayerTimer = 0
      groupEl.classList.remove('graph-zoom-group--panning')
    }

    const zoomBehavior: ZoomBehavior<SVGSVGElement, unknown> = d3Zoom<SVGSVGElement, unknown>()
      .scaleExtent([GRAPH_ZOOM_MIN, GRAPH_ZOOM_MAX])
      .filter(event => {
        // Wheel input is ours (see `onWheel` below): d3's wheel handler zooms
        // on every scroll, which turns a two-finger swipe into a zoom.
        if (event.type === 'wheel') return false
        // The middle button pans from anywhere, a node included: d3-drag
        // takes only the left one.
        if (event.type === 'mousedown' && event.button === 1) return true
        // Block pan-drags that originate on a node so node-drag wins.
        const target = event.target as Element | null
        if (target && target.closest('[data-graph-node]')) return false
        return !event.ctrlKey && !event.button
      })
      .on('zoom', event => {
        // A pan or a zoom of the user's ends a "Show in graph" follow.
        if (event.sourceEvent) followId = null
        groupSel.attr('transform', event.transform.toString())
        farCamera = { k: event.transform.k, x: event.transform.x, y: event.transform.y }
        paintFarPlane()
        // A moving camera under an active dim takes the veils with it.
        if (zoomGroup.classList.contains('graph-zoom-group--dimmed')) coverGraph()
        if (event.transform.k !== zoomScale) {
          dropPanLayer()
          zoomScale = event.transform.k
          setZoom(zoomScale)
        } else {
          holdPanLayer()
        }
        // Persist the camera so re-mounting the section restores pan/zoom.
        // Captures programmatic transforms too (fit-to-viewport, focus,
        // search) — they all flow through this handler via zoom.transform.
        persistedGraphState.camera = {
          k: event.transform.k,
          x: event.transform.x,
          y: event.transform.y,
        }
      })
    svgSel.call(zoomBehavior)

    // Wheel gestures, the way Obsidian's graph reads them (TASKS.md,
    // 2026-10-01): any vertical scroll ZOOMS around the pointer — mouse
    // wheel and two-finger swipe alike — and panning is dragging (the
    // canvas, or the middle button from anywhere). A first build tried to
    // tell a notched wheel from a swipe by its event shape and keep
    // swipe-pan; real mice with smoothed drivers fell outside it, and
    // Miguel had accepted the trade from the start, so the shape test now
    // only picks the zoom CURVE: whole 120-unit ticks zoom per notch (macOS
    // accelerates the pixel delta, so a slow deliberate notch would barely
    // move a pixel-based zoom), and continuous input zooms by its pixels.
    // A horizontal-dominant scroll still pans sideways, which keeps the
    // wheel tilt and Shift+scroll useful.
    function wheelTicks(e: WheelEvent): number {
      const wdy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
      if (e.deltaMode !== 0) return e.deltaY === 0 ? 0 : -Math.sign(e.deltaY)
      if (typeof wdy !== 'number' || wdy === 0 || wdy % 120 !== 0) return 0
      if (!Number.isInteger(e.deltaY)) return 0
      return wdy / 120
    }
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1
      const dx = e.deltaX * unit
      const dy = e.deltaY * unit
      const rect = svgEl.getBoundingClientRect()
      const point: [number, number] = [e.clientX - rect.left, e.clientY - rect.top]
      if (e.ctrlKey || e.metaKey) {
        // Pinch deltas are small and frequent; a mouse wheel with ⌘ sends
        // ~100px steps. Clamp so one wheel notch is a comfortable zoom.
        const step = Math.max(-50, Math.min(50, dy))
        zoomBehavior.scaleBy(svgSel, Math.pow(2, -step * 0.01), point)
        return
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        const k = zoomTransform(svgEl).k
        zoomBehavior.translateBy(svgSel, -dx / k, 0)
        return
      }
      const ticks = wheelTicks(e)
      if (ticks !== 0) {
        zoomBehavior.scaleBy(svgSel, Math.pow(1.18, ticks), point)
        return
      }
      const step = Math.max(-50, Math.min(50, dy))
      zoomBehavior.scaleBy(svgSel, Math.pow(2, -step * 0.01), point)
    }
    svgEl.addEventListener('wheel', onWheel, { passive: false })

    // Empty-canvas click clears the sticky selection. We track pointer down/up
    // ourselves so we don't clear after a pan-drag ends — d3-zoom doesn't emit
    // a click for that, but the browser still does.
    let bgPointerDown: { x: number; y: number; onNode: boolean } | null = null
    function onBgPointerDown(e: PointerEvent) {
      // Only a left click clears the selection.
      if (e.button !== 0) return
      const t = e.target as Element | null
      bgPointerDown = {
        x: e.clientX,
        y: e.clientY,
        onNode: !!(t && t.closest('[data-graph-node]')),
      }
    }
    function onBgPointerUp(e: PointerEvent) {
      const start = bgPointerDown
      bgPointerDown = null
      if (!start || start.onNode) return
      if (Math.abs(e.clientX - start.x) > 3 || Math.abs(e.clientY - start.y) > 3) return
      clearPendingClick()
      if (selectedId !== null) {
        selectedId = null
        applyHover(null)
      }
    }
    svgEl.addEventListener('pointerdown', onBgPointerDown)
    svgEl.addEventListener('pointerup', onBgPointerUp)
    // A middle press pans (the zoom filter above) and takes no default
    // action, such as autoscroll where the platform has it. On mousedown:
    // cancelling the pointerdown would hold back the mousedown d3-zoom pans
    // from.
    function onMiddleDown(e: MouseEvent) {
      if (e.button === 1) e.preventDefault()
    }
    svgEl.addEventListener('mousedown', onMiddleDown)

    // Auto-fit the existing layout to the current viewport. Saved positions
    // were captured under whatever container size the user had at save time,
    // which may be very different from now (e.g. positions saved while the
    // graph was constrained to a narrow column, then we switched to a full-
    // window layer). Compute the bounding box of all node positions and fit
    // it into the viewport with padding.
    //
    // Generalised over a node subset so "fit to matches" (search) and
    // "fit to neighbourhood" (focus) reuse the same camera transform path.
    // `kMax` lets focus zoom in tighter than the default 2× cap used for
    // the all-nodes fit.
    //
    // Sidebar-aware: the graph SVG is `position: fixed; inset: 0` so the
    // sidebar (z-index 22) sits *on top* of part of the viewport. Without
    // a left inset, a search whose only match sits near the left edge of
    // the bbox lands behind the sidebar. The right-side controls panel is
    // narrow and collapsible enough that we don't bother insetting for it.
    function getViewportInsets() {
      let left = 0
      const sidebar = document.querySelector<HTMLElement>('.sidebar:not(.sidebar--hidden)')
      if (sidebar) left = sidebar.getBoundingClientRect().width
      // Top inset clears the frosted titlebar, which is opaque over the graph
      // and sealed above this view's stacking context; bottom clears the
      // stats badge. Read from the CSS so it follows the bar's height.
      return { left, top: chromeInset(), right: 0, bottom: 24 }
    }
    function computeFitTransformFor(subset: SimNode[], kMax = 2) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const n of subset) {
        const x = n.x ?? 0, y = n.y ?? 0
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      if (!isFinite(minX)) return zoomIdentity
      const insets = getViewportInsets()
      const availLeft = insets.left
      const availRight = w - insets.right
      const availTop = insets.top
      const availBottom = h - insets.bottom
      const availW = Math.max(1, availRight - availLeft)
      const availH = Math.max(1, availBottom - availTop)
      const padding = 80
      const bboxW = Math.max(1, maxX - minX)
      const bboxH = Math.max(1, maxY - minY)
      const scaleX = (availW - padding * 2) / bboxW
      const scaleY = (availH - padding * 2) / bboxH
      const k = Math.min(kMax, Math.max(GRAPH_ZOOM_MIN, Math.min(scaleX, scaleY)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      // Centre on the available rect's midpoint, not the SVG's midpoint.
      const availCx = (availLeft + availRight) / 2
      const availCy = (availTop + availBottom) / 2
      const tx = availCx - k * cx
      const ty = availCy - k * cy
      return zoomIdentity.translate(tx, ty).scale(k)
    }
    // Restore the persisted camera if we have one — that's the core of
    // pan/zoom persistence across visits. Otherwise fall back to fitting
    // all nodes to the viewport. The persisted transform was captured
    // under whatever sidebar state the user left, so we apply it as-is.
    const initialTransform = persistedGraphState.camera
      ? zoomIdentity
          .translate(persistedGraphState.camera.x, persistedGraphState.camera.y)
          .scale(persistedGraphState.camera.k)
      : computeFitTransformFor(simNodes)
    svgSel.call(zoomBehavior.transform, initialTransform)
    zoomScale = initialTransform.k
    setZoom(zoomScale)

    // Expose an imperative refit so the panel's "Zoom to fit" can re-run the
    // bbox computation against current node positions.
    fitToViewportRef.current = () => {
      const t = computeFitTransformFor(simNodes)
      svgSel.call(zoomBehavior.transform, t)
      zoomScale = t.k
      setZoom(zoomScale)
    }

    // "Show in graph": the node in the middle of the view, zoomed in until
    // its label is fully in (or closer, if the view already is), selected
    // as a click selects it, so its connections light up; and its focus
    // ring for a few seconds. We tolerate the focus id not matching any
    // visible node — it just means the block isn't currently in the graph.
    let focusClearTimer: number | null = null
    function centerOn(id: string) {
      const target = simNodesById.get(id)
      if (!target) return
      // Where the label is fully in: its own room, or the floor while the
      // labels are still being placed.
      const own = labelZoom[simNodes.indexOf(target)] ?? Infinity
      const floor = tuningRef.current.fadeZoom
      const kLabel = labelFullZoom(Number.isFinite(own) ? own : floor, floor)
      const k = Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, zoomScale, kLabel))
      const insets = getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const t = zoomIdentity.translate(cx - k * (target.x ?? 0), cy - k * (target.y ?? 0)).scale(k)
      svgSel.call(zoomBehavior.transform, t)
      zoomScale = t.k
      setZoom(zoomScale)
    }
    function clearFocusHighlight() {
      if (focusClearTimer != null) {
        clearTimeout(focusClearTimer)
        focusClearTimer = null
      }
      for (const g of nodeEls.values()) g.classList.remove('graph-node--focused')
    }
    applyFocusRef.current = (id) => {
      clearFocusHighlight()
      if (!id) return
      if (!simNodesById.has(id)) return
      centerOn(id)
      // The layout may still be moving the node: the camera follows it until
      // the simulation ends, or until a pan or a zoom of the user's.
      followId = sim.alpha() >= sim.alphaMin() ? id : null
      clearPendingClick()
      selectedId = id
      applyHover(id)
      const g = nodeEls.get(id)
      if (g) g.classList.add('graph-node--focused')
      focusClearTimer = window.setTimeout(clearFocusHighlight, 4000)
    }

    // In-graph search: highlight matches, dim everything else, frame the
    // viewport around the match bbox. Empty match set clears the highlight
    // and leaves the camera where it is.
    function clearSearchHighlight() {
      groupEl.classList.remove('graph-zoom-group--searching')
      for (const g of nodeEls.values()) g.classList.remove('graph-node--match')
    }
    applySearchRef.current = (ids) => {
      if (ids.size === 0) {
        clearSearchHighlight()
        return
      }
      // Clear the focus highlight if both are active — search wins.
      clearFocusHighlight()
      groupEl.classList.add('graph-zoom-group--searching')
      const matchedNodes: SimNode[] = []
      for (const [nid, g] of nodeEls) {
        const isMatch = ids.has(nid)
        g.classList.toggle('graph-node--match', isMatch)
        if (isMatch) {
          const sn = simNodesById.get(nid)
          if (sn) matchedNodes.push(sn)
        }
      }
      if (matchedNodes.length > 0) {
        const t = computeFitTransformFor(matchedNodes, 2.5)
        svgSel.call(zoomBehavior.transform, t)
        zoomScale = t.k
        setZoom(zoomScale)
      }
    }

    // The force handles are named so the tuning sliders can retune them
    // live (applyTuning below). No centring by default: it pulls every
    // unpinned node toward the centroid each tick, which feels like an
    // invisible spring back when you drag a hub; the Centre force slider
    // adds it by choice. Collision keeps the discs apart and nothing more:
    // labels make their own room by zoom (lib/graph-labels.ts), and when
    // the layout reserved it instead, every node sat a label's width from
    // every other and the clusters died into a uniform cloud (TASKS.md,
    // 2026-10-01).
    const t0 = tuningRef.current
    const linkF = forceLink<SimNode, SimEdge>(simEdges)
      .id((d: SimNode) => d.id)
      .distance(t0.linkDistance)
      .strength(t0.linkForce)
    const chargeF = forceManyBody<SimNode>()
      .strength(-30 * t0.repelForce)
      .distanceMax(Math.max(400, t0.linkDistance * 2))
    const collideF = forceCollide<SimNode>().radius(d => nodeRadius(d) * t0.nodeSize + 3)
    const centreXF = forceX<SimNode>(0).strength(0)
    const centreYF = forceY<SimNode>(0).strength(0)
    const sim = forceSimulation<SimNode, SimEdge>(simNodes)
      .force('link', linkF)
      .force('charge', chargeF)
      .force('collide', collideF)
      .force('centre-x', centreXF)
      .force('centre-y', centreYF)
      .force('anchor', anchorForce)
      .alphaDecay(0.06)
      .alphaMin(0.01)

    // Imperative tick: write to attributes, no React re-render. rAF batched
    // so we never paint twice in the same frame.
    let frame = 0
    function paintEdge(i: number) {
      const e = simEdges[i]!
      const s = e.source as SimNode
      const t = e.target as SimNode
      const line = lineEls[i]!
      const x1 = String(s.x ?? 0)
      const y1 = String(s.y ?? 0)
      const x2 = String(t.x ?? 0)
      const y2 = String(t.y ?? 0)
      line.setAttribute('x1', x1)
      line.setAttribute('y1', y1)
      line.setAttribute('x2', x2)
      line.setAttribute('y2', y2)
      // A gradient edge's colour runs from end to end in user space, so
      // the gradient follows the line.
      const grad = gradientEls[i]
      if (grad) {
        grad.setAttribute('x1', x1)
        grad.setAttribute('y1', y1)
        grad.setAttribute('x2', x2)
        grad.setAttribute('y2', y2)
      }
    }
    function paintNode(n: SimNode) {
      nodeEls.get(n.id)?.setAttribute('transform', `translate(${n.x ?? 0},${n.y ?? 0})`)
    }
    function paint() {
      frame = 0
      // The first paint places the labels. While the layout runs they follow
      // a few times a second, and the simulation's end places them for good.
      if (performance.now() - lastPlaced > 400) placeLabels()
      for (let i = 0; i < simEdges.length; i++) paintEdge(i)
      for (const n of simNodes) paintNode(n)
      if (followId !== null) centerOn(followId)
      // The glow follows the graph's centre of mass as the layout moves it.
      farCentroid = centroidOf(simNodes)
      paintFarPlane()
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
      // Nodes that had no saved position on load are saved where they
      // settled; after a drag or an Animate run, everything re-pins where
      // it stands and what moved is saved.
      const positions = new Map<string, { x: number; y: number }>()
      for (const n of simNodes) {
        if (!initiallySaved.has(n.id) && n.x != null && n.y != null) {
          positions.set(n.id, { x: n.x, y: n.y })
        }
      }
      if (repinOnEnd) {
        repinOnEnd = false
        anchorsOn = false
        for (let i = 0; i < simNodes.length; i++) {
          const n = simNodes[i]!
          if (n.x == null || n.y == null) continue
          n.fx = n.x
          n.fy = n.y
          if (Math.hypot(n.x - anchorX[i]!, n.y - anchorY[i]!) > 0.5) {
            positions.set(n.id, { x: n.x, y: n.y })
          }
        }
      }
      placeLabels()
      // The labels have their places: the followed node gets its last
      // centring at the zoom its label needs.
      if (followId !== null) {
        centerOn(followId)
        followId = null
      }
      if (positions.size > 0) {
        void localDataService.saveGraphPositions(
          Array.from(positions, ([nodeId, pos]) => ({ nodeId, x: pos.x, y: pos.y })),
        )
      }
    })

    simRef.current = sim

    // A hidden node leaves the forces: its links go, it repels nothing,
    // collides with nothing and feels no centring, and it stays pinned
    // where it stood. Tags are a clustering agent, so the layout with them
    // is a different layout from the one without (TASKS.md, 2026-10-01).
    function applyVisibilityToForces() {
      const t = tuningRef.current
      linkF.links(simEdges.filter(e => !isHidden(e.source as SimNode) && !isHidden(e.target as SimNode)))
      chargeF.strength(d => (isHidden(d) ? 0 : -30 * t.repelForce))
      collideF.radius(d => (isHidden(d) ? 0 : nodeRadius(d) * t.nodeSize + 3))
    }

    // The tuning sliders, applied to the live simulation and the drawing.
    function applyTuning() {
      const t = tuningRef.current
      linkF.distance(t.linkDistance).strength(t.linkForce)
      chargeF.distanceMax(Math.max(400, t.linkDistance * 2))
      applyVisibilityToForces()
      let cx = 0
      let cy = 0
      for (const n of simNodes) {
        cx += n.x ?? 0
        cy += n.y ?? 0
      }
      centreXF.x(cx / simNodes.length).strength(d => (isHidden(d) ? 0 : t.centreForce * 0.1))
      centreYF.y(cy / simNodes.length).strength(d => (isHidden(d) ? 0 : t.centreForce * 0.1))
      setZoom(zoomScale)
      placeLabels()
    }

    // The visible layout, unpinned so it can re-settle; a hidden node holds
    // its spot. Saved positions pin every node, so a force that changed has
    // nothing to show until something lets the layout move again.
    function unpinVisible() {
      for (const n of simNodes) {
        if (n.id === draggingId) continue
        if (isHidden(n)) {
          n.fx = n.x
          n.fy = n.y
          continue
        }
        n.fx = null
        n.fy = null
      }
    }

    // A force slider moves: the layout re-settles under it in real time,
    // staying warm while the slider keeps moving, and cooling shortly after
    // the last change — the end re-pins and saves what it found.
    let tuneTimer = 0
    function tuneLive() {
      if (!repinOnEnd) snapshotPositions()
      anchorsOn = false
      unpinVisible()
      repinOnEnd = true
      sim.alphaTarget(0.3).restart()
      if (tuneTimer !== 0) window.clearTimeout(tuneTimer)
      tuneTimer = window.setTimeout(() => {
        tuneTimer = 0
        sim.alphaTarget(0)
      }, 600)
    }
    applyTuningRef.current = (live?: boolean) => {
      applyTuning()
      if (live) tuneLive()
    }
    applyTuning()

    // A flipped switch re-arranges the graph, one settling run: what was
    // shown or hidden changes the forces, so the shape that fits them is a
    // different shape.
    function reflow() {
      applyVisibilityToForces()
      if (!repinOnEnd) snapshotPositions()
      anchorsOn = false
      unpinVisible()
      repinOnEnd = true
      sim.alpha(0.6).alphaTarget(0).restart()
    }
    reflowRef.current = reflow

    return () => {
      window.removeEventListener('resize', paintFarPlane)
      sim.stop()
      simRef.current = null
      fitToViewportRef.current = null
      applyFocusRef.current = null
      applySearchRef.current = null
      placeLabelsRef.current = null
      applyTuningRef.current = null
      reflowRef.current = null
      if (tuneTimer !== 0) window.clearTimeout(tuneTimer)
      graphElsRef.current = null
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== zoomSheet)
      dropPanLayer()
      if (focusClearTimer != null) clearTimeout(focusClearTimer)
      if (frame) cancelAnimationFrame(frame)
      clearPendingClick()
      svgSel.on('.zoom', null)
      window.removeEventListener('keydown', onAltDown)
      svgEl.removeEventListener('wheel', onWheel)
      svgEl.removeEventListener('pointerdown', onBgPointerDown)
      svgEl.removeEventListener('pointerup', onBgPointerUp)
      svgEl.removeEventListener('mousedown', onMiddleDown)
      cancelHover()
      nodeVeil.removeEventListener('transitionend', onVeilFaded)
      zoomGroup.classList.remove('graph-zoom-group--dimmed')
      edgesGroup.innerHTML = ''
      nodesGroup.innerHTML = ''
      raisedEdges.innerHTML = ''
      raisedNodes.innerHTML = ''
    }
  }, [data, simNodes, simEdges, openBlock, navigateToTag, showPreview, schedulePreviewHide, moveTooltip, buildTick])

  // A colour picked while the graph is open tints the elements again, the
  // simulation untouched. The build effect tints what it makes itself, so a
  // rebuild for any reason paints coloured from its first frame.
  useEffect(() => {
    const els = graphElsRef.current
    if (els) applyTagTints(els, simNodes, tagColors)
  }, [tagColors, simNodes, simEdges])

  // Apply / clear the focus highlight whenever the prop or the underlying
  // simulation changes. Depends on simNodes so a graph rebuild re-applies
  // the focus to the freshly-mounted node group.
  useEffect(() => {
    applyFocusRef.current?.(focusBlockId ?? null)
  }, [focusBlockId, simNodes])

  // "Show in graph" asks to see one block, so the switch hiding it turns on.
  // Once per focus while mounted: a rebuild re-applies the focus, and a
  // switch turned back off after that stays off.
  const revealedFocusRef = useRef<string | null>(null)
  useEffect(() => {
    if (!focusBlockId || !data || revealedFocusRef.current === focusBlockId) return
    const node = data.nodes.find(n => n.id === focusBlockId)
    if (!node) return
    revealedFocusRef.current = focusBlockId
    if (node.kind === 'block' && !node.tag) setShowUntagged(true)
  }, [focusBlockId, data])

  // Apply / clear search highlight when matches or the simulation change.
  useEffect(() => {
    applySearchRef.current?.(searchMatches)
  }, [searchMatches])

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

  // The tooltip's tag glyph and name take the tag's colour through the same
  // seam as the chip: `--tag-tint` on the element, today's ink as the
  // fallback. On the tooltip's inverted surface the var resolves to the
  // other theme's palette (primitives.css flips its colour scheme).
  const tooltipTagName = tooltip?.node.tag ? tagColors.get(tooltip.node.tag) : undefined
  const tooltipTint = tooltipTagName
    ? ({ '--tag-tint': tagTintVar(tooltipTagName) } as CSSProperties)
    : undefined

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
      <div className={`graph-controls ${panelOpen ? 'graph-controls--open' : 'graph-controls--collapsed'}`}>
        <button
          type="button"
          className="graph-controls-header"
          onClick={() => setPanelOpen(o => !o)}
          aria-expanded={panelOpen}
        >
          <span className="graph-controls-title">Graph</span>
          <Icon name={panelOpen ? 'chevron_up' : 'chevron_down'} size={16} className="graph-controls-chevron" />
        </button>
        {panelOpen && (
          <div className="graph-controls-body">
            <div className="graph-control-row graph-control-row--stacked">
              <span className="graph-control-label">Search</span>
              <input
                type="search"
                className="graph-search-input"
                placeholder="Find a node…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <label className="graph-control-row">
              <span className="graph-control-label">Show tags</span>
              <span
                className={`graph-toggle ${showTags ? 'graph-toggle--on' : ''}`}
                role="switch"
                aria-checked={showTags}
              >
                <input
                  type="checkbox"
                  className="graph-toggle-input"
                  checked={showTags}
                  onChange={(e) => {
                    reflowOnToggle.current = true
                    setShowTags(e.target.checked)
                  }}
                />
                <span className="graph-toggle-knob" />
              </span>
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show untagged</span>
              <span
                className={`graph-toggle ${showUntagged ? 'graph-toggle--on' : ''}`}
                role="switch"
                aria-checked={showUntagged}
              >
                <input
                  type="checkbox"
                  className="graph-toggle-input"
                  checked={showUntagged}
                  onChange={(e) => {
                    reflowOnToggle.current = true
                    setShowUntagged(e.target.checked)
                  }}
                />
                <span className="graph-toggle-knob" />
              </span>
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Always show labels</span>
              <span
                className={`graph-toggle ${alwaysShowLabels ? 'graph-toggle--on' : ''}`}
                role="switch"
                aria-checked={alwaysShowLabels}
              >
                <input
                  type="checkbox"
                  className="graph-toggle-input"
                  checked={alwaysShowLabels}
                  onChange={(e) => setAlwaysShowLabels(e.target.checked)}
                />
                <span className="graph-toggle-knob" />
              </span>
            </label>
            <details className="graph-tuning">
              <summary className="graph-tuning-summary">
                <Icon name="chevron_right" size={12} className="graph-tuning-chevron" />
                Tuning
              </summary>
              <div className="graph-tuning-body">
                {TUNING_SLIDERS.map(({ key, label, min, max, step, force }) => (
                  <label key={key} className="graph-tuning-row">
                    <span className="graph-tuning-label">
                      {label}
                      <span className="graph-tuning-value">
                        {key === 'linkDistance' ? tuning[key] : tuning[key].toFixed(2)}
                      </span>
                    </span>
                    <input
                      type="range"
                      className="graph-tuning-slider"
                      min={min}
                      max={max}
                      step={step}
                      value={tuning[key]}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        if (force) forceTuneRef.current = true
                        setTuning(t => ({ ...t, [key]: value }))
                      }}
                    />
                  </label>
                ))}
              </div>
            </details>
            <div className="graph-controls-actions">
              <button
                type="button"
                className="graph-controls-action"
                onClick={handleZoomToFit}
              >
                <Icon name="zoom_fit" size={16} />
                Zoom to fit
              </button>
              <button
                type="button"
                className="graph-controls-action graph-controls-action--danger"
                onClick={handleResetLayout}
              >
                <Icon name="arrow_counterclockwise" size={16} />
                Reset layout
              </button>
            </div>
          </div>
        )}
      </div>
      {/* Far behind the graph, moving with it in parallax (D84). */}
      <div className="graph-far-plane" aria-hidden="true">
        <div ref={farDotsRef} className="graph-far-dots" />
        <div ref={farGlowRef} className="graph-far-glow" />
      </div>
      <svg ref={svgRef} className="graph-svg" width="100%" height="100%">
        <g ref={zoomGroupRef}>
          <g ref={edgesGroupRef} className="graph-edges" />
          <rect ref={edgeVeilRef} className="graph-veil graph-veil--edges" />
          <rect ref={nodeSpanRef} className="graph-veil-span" />
          <g ref={nodesGroupRef} className="graph-nodes" />
          <rect ref={nodeVeilRef} className="graph-veil graph-veil--nodes" />
          <rect ref={raisedSpanRef} className="graph-veil-span" />
          <g ref={raisedEdgesRef} className="graph-edges graph-raised" />
          <g ref={raisedNodesRef} className="graph-nodes graph-raised" />
        </g>
      </svg>
      {preview && (
        <GraphNodePreview
          key={preview.blockId}
          blockId={preview.blockId}
          x={preview.x}
          y={preview.y}
          onPointerEnter={cancelPreviewHide}
          onPointerLeave={schedulePreviewHide}
          onHoist={(id) => {
            setPreview(null)
            void openBlock(id)
          }}
        />
      )}
      {tooltip && (
        <div
          ref={tooltipElRef}
          className="graph-tooltip"
          style={{ left: tooltip.pageX + 14, top: tooltip.pageY + 14 }}
        >
          <div className="graph-tooltip-label" style={tooltip.node.kind === 'tag' ? tooltipTint : undefined}>
            {tooltip.node.kind === 'tag' && tooltip.node.tag ? (
              <>
                <TagIcon className="graph-tooltip-tag-icon" />
                {displayTagName(tooltip.node.tag)}
              </>
            ) : (
              tooltip.node.label
            )}
          </div>
          {tooltip.node.kind === 'block' && tooltip.node.tag && (
            <div className="graph-tooltip-tag" style={tooltipTint}>
              <TagIcon className="graph-tooltip-tag-icon" />
              {displayTagName(tooltip.node.tag)}
            </div>
          )}
          {tooltip.node.kind === 'tag' && (
            <div className="graph-tooltip-tag">Tag</div>
          )}
        </div>
      )}
    </div>
  )
}
