import { displayTagName } from '@aleph/shared'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
import { drag as d3Drag, type D3DragEvent } from 'd3-drag'
import { select } from 'd3-selection'
import { zoom as d3Zoom, zoomIdentity, zoomTransform, type ZoomBehavior } from 'd3-zoom'
import type { GraphData, GraphEdge, GraphNode, GraphPosition } from '@aleph/shared'
import { useGraphData } from '../hooks/useGraphData.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'
import { useTagColors } from '../hooks/useTagColors.js'
import { auditFrame } from '../lib/audit.js'
import { chromeInset } from '../lib/chrome.js'
import { tagTintVar } from '../lib/tag-tint.js'
import {
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  LABEL_MIN_ZOOM,
  LABEL_REF_PX,
  labelFullZoom,
  labelOpacity,
  labelReach,
  labelZooms,
  wrapLabel,
  type LabelSite,
} from '../lib/graph-labels.js'
import { labelZoomsAway } from '../lib/graph-label-worker.js'
import { paintOverlay } from '../lib/graph-canvas.js'
import { GraphLayer } from '../lib/graph-gl.js'
import { buildGridAway } from '../lib/graph-grid-worker.js'
import { nodeAt, type NearPlaces } from '../lib/graph-hit.js'
import { ColorChannels, cubicBezier, resolveGraphPaints, type GraphPaints } from '../lib/graph-paints.js'
import {
  createScene,
  labelBox,
  screenMeasures,
  type GraphCamera,
  type GraphScene,
  type GraphViewport,
  type RaisedState,
} from '../lib/graph-scene.js'
import { GraphNodePreview } from './GraphNodePreview.js'
import '../styles/graph.css'
import { Icon } from './Icon.js'
import { Switch } from './buttons/Switch.js'
import { TagIcon } from './BulletShape.js'

type SimNode = SimulationNodeDatum & GraphNode & {
  fx?: number | null
  fy?: number | null
}

type SimEdge = SimulationLinkDatum<SimNode> & { kind: GraphEdge['kind'] }

// The graph is drawn on two canvases (docs/plans/graph-canvas.md;
// docs/plans/ea14-the-graph-at-a-million.md, EA14c). The build effect keeps
// the simulation, the drag, the zoom, the hover timing and the click rules,
// and fills a scene (lib/graph-scene.ts) that the GPU's layer
// (lib/graph-gl.ts) and the canvas above it (`paintOverlay`,
// lib/graph-canvas.ts) draw through the camera, a frame at a time, only
// when something changed: a tick, a camera move, a hover, a fade, a switch.
// The semantic zoom (lib/graph-labels.ts) stretches the space between nodes
// while a node's size and its label's follow their own, slower curves, and
// each label fades in at the zoom from which it has room.

/**
 * The scene as drawn, for probes and specs, exposed on `.graph-view` as
 * `__graph()` the way the outliner exposes `__rows` (VZ1).
 */
export interface GraphSnapshot {
  camera: GraphCamera
  /** The layout still running: false once it has settled, and while the view hides. */
  settling: boolean
  /** The veils' progress, 0 to 1. */
  dim: number
  hovered: string | null
  searching: boolean
  nodes: Array<{
    id: string
    kind: GraphNode['kind']
    tag: string | null
    /** World position. */
    x: number
    y: number
    /** Screen position and radius. */
    sx: number
    sy: number
    sr: number
    hidden: boolean
    /** In the highlight. */
    lit: boolean
    /** Above the veils, lit or fading back. */
    raised: boolean
    match: boolean
    focused: boolean
    /** A disc's fill or a ring's stroke at rest, and lit. */
    fill: string
    fillHi: string
    label: {
      lines: string[]
      opacity: number
      /** The font size on screen. */
      px: number
      left: number
      top: number
      width: number
      height: number
    }
  }>
  edges: Array<{
    source: string
    target: string
    kind: GraphEdge['kind']
    hidden: boolean
    lit: boolean
    /** A solid edge's stroke at rest, or null for a gradient edge. */
    stroke: string | null
    /** A gradient edge's stops at rest. */
    stops: [string, string] | null
  }>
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

/** A value moving from `from` to `to` over `duration` ms since `start`. */
interface Tween {
  from: number
  to: number
  start: number
  duration: number
}

/** What the drag takes hold of: the node, at its screen point, so d3-drag's coordinates stay in pixels. */
interface DragSubject {
  x: number
  y: number
  node: SimNode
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
  // The calendar's days, on until you leave them out (your Inbox, 2026-10-28).
  showDays: true,
  alwaysShowLabels: false,
  searchQuery: '',
  camera: null as { k: number; x: number; y: number } | null,
  tuning: loadTuning(),
}

interface GraphViewProps {
  // When set, the build effect centres the matching node and selects it
  // (entered via the outliner's "Show in graph", offered only for a node
  // the graph draws: a block's id, or a tag's node, `tag:<name>`, for a
  // tag's own block). Treated as a one-shot: applied once per value, then
  // user pan/zoom or a search supersedes it.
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
  const { data, loading, error } = useGraphData(shown)
  const shownRef = useRef(shown)
  shownRef.current = shown
  // Bumped when a deferred rebuild is due; the build effect depends on it.
  const [buildTick, setBuildTick] = useState(0)
  const needsBuildRef = useRef(false)
  // Hidden, the scene rests; shown, it goes on (the build effect's `rest`).
  // A rebuild due at this show makes a scene of its own instead. At the
  // commit that hides the view, before the next frame: at 25,000 blocks a
  // tick of the layout holds the window a second and a half, and an effect
  // after the paint let another start.
  const restRef = useRef<((rest: boolean) => void) | null>(null)
  useLayoutEffect(() => {
    if (!shown) restRef.current?.(true)
    else if (!needsBuildRef.current) restRef.current?.(false)
  }, [shown])
  useEffect(() => {
    if (shown && needsBuildRef.current) {
      needsBuildRef.current = false
      setBuildTick(t => t + 1)
    }
  }, [shown])
  const { jumpToBlock, navigateToTag } = useNavigationContext()
  const { bump } = useDataVersion()
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glCanvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<Simulation<SimNode, SimEdge> | null>(null)
  // Imperative hook the build effect populates so the panel can call
  // "Zoom to fit" without forcing the whole effect to re-run.
  const fitToViewportRef = useRef<(() => void) | null>(null)
  // Imperative APIs exported by the build effect: apply focus highlight +
  // neighborhood zoom; apply search highlight + fit-to-matches. Set inside
  // the build effect, called from outer effects keyed on the relevant state.
  const applyFocusRef = useRef<((id: string | null) => void) | null>(null)
  const applySearchRef = useRef<((ids: Set<string>) => void) | null>(null)
  // Applies the switches to the scene and places the labels again: a
  // hidden node makes no room and takes none.
  const applySwitchesRef = useRef<(() => void) | null>(null)
  // Resolves the tag colours into the scene's paints again (a colour
  // picked while the graph is open).
  const applyTintsRef = useRef<(() => void) | null>(null)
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
  const [showDays, setShowDays] = useState(() => persistedGraphState.showDays)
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
  // The switches, for the build effect, which runs outside React.
  const visibilityRef = useRef({ showTags, showUntagged, showDays, alwaysShowLabels })

  // Mirror panel state into the module-level cache so the next mount of
  // this component restores what the user left behind. Camera transform
  // is mirrored from inside the d3-zoom handler in the build effect.
  useEffect(() => { persistedGraphState.panelOpen = panelOpen }, [panelOpen])
  useEffect(() => { persistedGraphState.showTags = showTags }, [showTags])
  useEffect(() => { persistedGraphState.showUntagged = showUntagged }, [showUntagged])
  useEffect(() => { persistedGraphState.showDays = showDays }, [showDays])
  useEffect(() => { persistedGraphState.alwaysShowLabels = alwaysShowLabels }, [alwaysShowLabels])
  useEffect(() => { persistedGraphState.searchQuery = searchQuery }, [searchQuery])

  // A switch applies to the scene without re-running the build effect: the
  // simulation is expensive to rebuild.
  useEffect(() => {
    visibilityRef.current = { showTags, showUntagged, showDays, alwaysShowLabels }
    applySwitchesRef.current?.()
    // Only a switch the user flipped re-arranges; "Show in graph" turning
    // one on quietly must not re-lay the graph out under them.
    if (reflowOnToggle.current) {
      reflowOnToggle.current = false
      reflowRef.current?.()
    }
  }, [showTags, showUntagged, showDays, alwaysShowLabels])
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
  // intentionally exists for the Cmd+F palette) and matches every node the
  // search rule finds by its label, a tag node by its tag's name too (S5,
  // docs/plans/s5-one-search.md); with none, what a typo may have meant. It
  // skips what the switches hide: a hidden node would take the camera to
  // nothing.
  // "Find a node" (EA14c): the main process finds the nodes by the one
  // search rule (services/graph-find.ts), asked again as the graph changes;
  // the window lights those the switches show, and keeps the last answer's
  // until the next lands.
  const [found, setFound] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    if (searchQuery.trim().length === 0) {
      setFound(new Set())
      return
    }
    let current = true
    void localDataService.findGraphNodes(searchQuery).then((answer) => {
      if (current) setFound(new Set(answer.ids))
    })
    return () => {
      current = false
    }
  }, [searchQuery, simNodes])
  const searching = searchQuery.trim().length > 0
  const searchMatches = useMemo<Set<string>>(() => {
    if (!searching) return new Set()
    const shown = (n: SimNode) => !((!showTags && n.kind === 'tag') || (!showUntagged && n.kind === 'block' && !n.tag) || (!showDays && n.day))
    return new Set(simNodes.filter((n) => found.has(n.id) && shown(n)).map((n) => n.id))
  }, [found, searching, simNodes, showTags, showUntagged, showDays])

  // Build / rebuild the simulation and the scene when data changes. The
  // canvas is painted imperatively, a frame at a time, so React never pays
  // for a tick, a zoom frame or a hover.
  useEffect(() => {
    if (!data || simNodes.length === 0) return
    // Hidden, the scene stands as it is; the rebuild runs at the next show.
    if (!shownRef.current) {
      needsBuildRef.current = true
      return
    }
    const host = containerRef.current
    const canvasEl = canvasRef.current
    const glCanvas = glCanvasRef.current
    if (!host || !canvasEl || !glCanvas) return
    const container: HTMLDivElement = host
    const canvas: HTMLCanvasElement = canvasEl
    const context = canvas.getContext('2d')
    if (!context) return
    const ctx: CanvasRenderingContext2D = context
    let alive = true

    // The view's size, read live: the window may have been resized since
    // the build, and the fit and the centring have to use what is there.
    const viewSize = () => ({
      w: container.clientWidth || 800,
      h: container.clientHeight || 600,
    })

    const indexOf = new Map<string, number>()
    simNodes.forEach((n, i) => indexOf.set(n.id, i))
    const simNodesById = new Map<string, SimNode>()
    for (const n of simNodes) simNodesById.set(n.id, n)
    const adjacency = new Map<string, Set<string>>()
    function linkAdjacency(a: string, b: string) {
      if (!adjacency.has(a)) adjacency.set(a, new Set())
      adjacency.get(a)!.add(b)
    }
    // Edges that touch an untagged block go with the "Show untagged"
    // switch, tag edges with "Show tags", and a day's with "Show days".
    const mutedIds = new Set<string>()
    const dayIds = new Set<string>()
    for (const n of simNodes) {
      if (n.kind === 'block' && !n.tag) mutedIds.add(n.id)
      if (n.day) dayIds.add(n.id)
    }
    // What the switches hide, for the forces and the drag: a hidden node
    // holds its spot, pinned, and exerts nothing (applyVisibilityToForces).
    function isHidden(n: SimNode): boolean {
      const { showTags, showUntagged, showDays } = visibilityRef.current
      return (!showTags && n.kind === 'tag') || (!showUntagged && n.kind === 'block' && !n.tag) || (!showDays && n.day === true)
    }

    // The scene: the nodes and edges as the painter reads them. We capture
    // each edge's endpoint IDs now, while simEdges still hold string IDs —
    // d3-force replaces them with SimNode objects once the simulation
    // starts.
    const scene: GraphScene = createScene(simNodes.length, simEdges.length, tuningRef.current.fadeZoom)
    const edgeEndpoints: Array<{ sourceId: string; targetId: string }> = []
    const mutedEdge = new Uint8Array(simEdges.length)
    const dayEdge = new Uint8Array(simEdges.length)
    simNodes.forEach((n, i) => {
      scene.r[i] = nodeRadius(n)
      scene.tag[i] = n.kind === 'tag' ? 1 : 0
    })
    // The labels' order of importance: the most connected node first, as
    // its radius says, then by index.
    Array.from(simNodes.keys())
      .sort((a, b) => scene.r[b]! - scene.r[a]! || a - b)
      .forEach((i, at) => { scene.rank[i] = at })
    let maxR = 0
    for (let i = 0; i < simNodes.length; i++) maxR = Math.max(maxR, scene.r[i]!)
    simEdges.forEach((e, i) => {
      const sourceId = typeof e.source === 'string' ? e.source : (e.source as SimNode).id
      const targetId = typeof e.target === 'string' ? e.target : (e.target as SimNode).id
      edgeEndpoints.push({ sourceId, targetId })
      scene.source[i] = indexOf.get(sourceId) ?? 0
      scene.target[i] = indexOf.get(targetId) ?? 0
      scene.dashed[i] = e.kind === 'supertag' ? 1 : 0
      if (mutedIds.has(sourceId) || mutedIds.has(targetId)) mutedEdge[i] = 1
      if (dayIds.has(sourceId) || dayIds.has(targetId)) dayEdge[i] = 1
      linkAdjacency(sourceId, targetId)
      linkAdjacency(targetId, sourceId)
    })
    // Hover reads a grid of the places (lib/graph-grid.ts, EA14c), built on
    // a thread of its own as the layout moves them. `drift` is how far any
    // node stands, across or down, from where the grid filed it; a lookup
    // widens by it, so it finds what testing every node finds, and past half
    // a cell the grid is built again.
    let near: NearPlaces | null = null
    let gridX: Float64Array | null = null
    let gridY: Float64Array | null = null
    let gridAsked = false
    function driftFrom(fromX: Float64Array, fromY: Float64Array): number {
      let most = 0
      for (let i = 0; i < simNodes.length; i++) {
        most = Math.max(most, Math.abs(scene.x[i]! - fromX[i]!), Math.abs(scene.y[i]! - fromY[i]!))
      }
      return most
    }
    function askGrid() {
      if (gridAsked) return
      gridAsked = true
      const atX = scene.x.slice()
      const atY = scene.y.slice()
      void buildGridAway(atX.slice(), atY.slice(), Math.max(1, 2 * maxR * tuningRef.current.nodeSize)).then(grid => {
        gridAsked = false
        if (!alive) return
        gridX = atX
        gridY = atY
        near = { grid, drift: driftFrom(atX, atY), maxR }
        if (near.drift > grid.cell / 2) askGrid()
      })
    }
    function syncPositions() {
      let drift = 0
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        const x = n.x ?? 0
        const y = n.y ?? 0
        scene.x[i] = x
        scene.y[i] = y
        if (gridX !== null) drift = Math.max(drift, Math.abs(x - gridX[i]!), Math.abs(y - gridY![i]!))
      }
      if (near !== null) {
        near.drift = drift
        if (drift > near.grid.cell / 2) askGrid()
      }
    }
    syncPositions()
    askGrid()
    function applyVisibility() {
      const { showTags, showUntagged, showDays, alwaysShowLabels } = visibilityRef.current
      for (let i = 0; i < simNodes.length; i++) scene.hidden[i] = isHidden(simNodes[i]!) ? 1 : 0
      for (let e = 0; e < simEdges.length; e++) {
        scene.edgeHidden[e] =
          (scene.dashed[e] !== 0 && !showTags) || (mutedEdge[e] !== 0 && !showUntagged) || (dayEdge[e] !== 0 && !showDays) ? 1 : 0
      }
      scene.alwaysLabels = alwaysShowLabels
    }
    applyVisibility()

    // Frames. One is requested by whatever changed the picture, and painted
    // at the next animation frame (`paint`, below); a running fade asks for
    // the next. Idle, nothing runs.
    let frame = 0
    let ticked = false
    function requestFrame() {
      if (frame === 0) frame = requestAnimationFrame(paint)
    }

    // The paints (lib/graph-paints.ts): the tokens resolved against the
    // container, again at a theme or colour change. Tag colours
    // (docs/plans/tag-colours.md): a block's disc fills with its first
    // tag's colour, a tag's ring strokes in it, and an edge whose two ends
    // differ runs a gradient between them; untinted, the ink steps.
    let paints: GraphPaints = resolveGraphPaints(container, tagColorsRef.current.values())
    let ease = cubicBezier(paints.ease)
    const channels = new ColorChannels()
    const layer = new GraphLayer(glCanvas, scene, channels)
    function onContextLost(e: Event) {
      e.preventDefault()
      layer.loseContext()
    }
    function onContextRestored() {
      layer.restore()
      requestFrame()
    }
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    glCanvas.addEventListener('webglcontextrestored', onContextRestored)
    function applyTints() {
      const tagColors = tagColorsRef.current
      const tintOf = new Array<string | null>(simNodes.length).fill(null)
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        const name = n.tag ? tagColors.get(n.tag) : undefined
        const tint = name ? paints.tints.get(name) : undefined
        if (tint) {
          tintOf[i] = name!
          scene.fill[i] = n.kind === 'tag' ? tint.tint : tint.disc
          scene.fillHi[i] = tint.tint
        } else {
          scene.fill[i] = n.kind === 'tag' ? paints.inkMuted : n.tag ? paints.inkFaint : paints.inkGhost
          scene.fillHi[i] = paints.accent
        }
      }
      for (let e = 0; e < simEdges.length; e++) {
        const a = tintOf[scene.source[e]!]
        const b = tintOf[scene.target[e]!]
        if (a === b) {
          // Both untinted: the edge's grey, lifting to the accent. Both one
          // tint: that tint's stop.
          const t = a === null ? null : paints.tints.get(a as never)!
          scene.stroke[e] = t ? t.stop : paints.ruleStrong
          scene.strokeHi[e] = t ? t.tint : paints.accent
          continue
        }
        // The ends differ. An untagged end runs from the edge's own grey and
        // lifts to the accent, as an untinted edge does.
        const ta = a === null ? null : paints.tints.get(a as never)!
        const tb = b === null ? null : paints.tints.get(b as never)!
        scene.stroke[e] = null
        scene.strokeHi[e] = null
        scene.stopA[e] = ta ? ta.stop : paints.ruleStrong
        scene.stopB[e] = tb ? tb.stop : paints.ruleStrong
        scene.stopAHi[e] = ta ? ta.tint : paints.accent
        scene.stopBHi[e] = tb ? tb.tint : paints.accent
      }
      layer.paintsChanged()
      requestFrame()
    }
    function repaint() {
      if (!alive) return
      paints = resolveGraphPaints(container, tagColorsRef.current.values())
      ease = cubicBezier(paints.ease)
      applyTints()
    }
    applyTints()
    applyTintsRef.current = () => {
      // A new tag colour may be one the palette has not resolved yet.
      repaint()
    }

    // Each label wraps onto at most two lines, and the placement below
    // needs its widest line. Measured at LABEL_REF_PX, once a placement
    // first needs it (EA14c: labels are placed for the nodes on screen): a
    // label's width scales with its font size, and the font size is all the
    // zoom changes.
    const measured = new Uint8Array(simNodes.length)
    let measureLabel: ((s: string) => number) | null = null
    let measureTagLabel: ((s: string) => number) | null = null
    function measurer(bold: boolean): (s: string) => number {
      const font = `${bold ? paints.semibold : 'normal'} ${LABEL_REF_PX}px ${paints.family}`
      return s => {
        ctx.font = font
        return ctx.measureText(s).width
      }
    }
    function measureNode(i: number) {
      if (measured[i] !== 0) return
      measured[i] = 1
      measureLabel ??= measurer(false)
      measureTagLabel ??= measurer(true)
      const measure = simNodes[i]!.kind === 'tag' ? measureTagLabel : measureLabel
      const lines = wrapLabel(simNodes[i]!.label, measure)
      scene.lines[i] = lines
      scene.width[i] = Math.max(...lines.map(measure))
    }
    // Every label measured again as it is next needed: a face that loaded.
    function forgetMeasures() {
      measured.fill(0)
      measureLabel = null
      measureTagLabel = null
    }

    // Drag wiring (TASKS.md, 2026-10-01). d3-drag runs on the canvas, and
    // takes hold of the node under the press (`subject`), carried at its
    // screen point so the drag's coordinates stay in pixels; the camera
    // converts them to world.
    let dragStartX = 0
    let dragStartY = 0
    let didMove = false
    // The node under a press, from mousedown to release. The node follows the
    // pointer a frame behind, so a fast drag slips off it, and the first move
    // can leave it before the drag is even recognised: the hover handlers
    // fired over and over, and the tooltip flashed while the node dropped to
    // its inactive colour and back. While this is set the hover handlers
    // stand down; once the press moves, the node keeps its highlight and the
    // tooltip stays away.
    let draggingId: string | null = null
    /** The layout before the drag under way, read for its undo step. */
    let layoutBefore: Promise<GraphPosition[]> | null = null

    // A drag moves its node alone: the rest of the graph holds still under
    // it, a layout still settling too, and nothing happens until the press
    // moves. On release the layout finds the node's new place: its
    // neighbourhood loosens, a neighbour nearly free and a neighbour's
    // neighbour anchored softly to where it stood, and whatever lies under
    // the drop unpins too, so collision pushes it out from under — a node
    // never comes to rest on top of another. The rest of the graph stays
    // pinned (anchoring it instead let one drag slide the whole cloud ~14
    // units on showoff.org, and the layout is the user's to keep). The
    // simulation settles, everything re-pins where it came to rest, and
    // what moved is saved. Your report, 2026-11-09: neighbours that
    // followed the pointer wobbled under it for the whole drag; the
    // simulation ran under the drag since 2026-10-01, when a drag that left
    // the layout alone could drop a node on top of another.
    const ANCHOR_BY_HOP = [0, 0.1, 0.8] as const
    const ANCHOR_LOOSENED = 0.8
    const anchorX = new Float64Array(simNodes.length)
    const anchorY = new Float64Array(simNodes.length)
    const anchorK = new Float64Array(simNodes.length)
    let anchorsOn = false
    // Where each node stood when the run that unpinned it began: the
    // simulation's end saves what moved off it.
    const restX = new Float64Array(simNodes.length)
    const restY = new Float64Array(simNodes.length)
    function snapshotPositions() {
      for (let i = 0; i < simNodes.length; i++) {
        restX[i] = simNodes[i]!.x ?? 0
        restY[i] = simNodes[i]!.y ?? 0
      }
    }
    // A pinned node let go, anchored where it stands. One already free
    // keeps its anchor, and a hidden one stays pinned.
    function loosen(i: number, k: number) {
      const n = simNodes[i]!
      if (n.fx == null || isHidden(n)) return
      anchorX[i] = n.x ?? 0
      anchorY[i] = n.y ?? 0
      anchorK[i] = k
      n.fx = null
      n.fy = null
    }
    function loosenNeighbourhood(from: SimNode) {
      const seen = new Set([from.id])
      let ring = [from.id]
      for (let hop = 1; hop < ANCHOR_BY_HOP.length; hop++) {
        const next: string[] = []
        for (const id of ring) {
          for (const nid of adjacency.get(id) ?? []) {
            if (seen.has(nid)) continue
            seen.add(nid)
            next.push(nid)
            const i = indexOf.get(nid)
            if (i !== undefined) loosen(i, ANCHOR_BY_HOP[hop]!)
          }
        }
        ring = next
      }
    }
    // Unpins what lies under the drop, so collision can push it out.
    function loosenNear(d: SimNode, x: number, y: number) {
      const reach = (nodeRadius(d) + 34) * tuningRef.current.nodeSize
      for (let i = 0; i < simNodes.length; i++) {
        const n = simNodes[i]!
        if (n === d) continue
        const dx = (n.x ?? 0) - x
        const dy = (n.y ?? 0) - y
        if (dx * dx + dy * dy <= reach * reach) loosen(i, ANCHOR_LOOSENED)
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

    // The camera: d3-zoom's transform on the canvas, mirrored here for the
    // painter and the hit-test.
    let camera: GraphCamera = { k: 1, x: 0, y: 0 }
    let zoomScale = 1
    const toWorld = (px: number, py: number): [number, number] =>
      [(px - camera.x) / camera.k, (py - camera.y) / camera.k]
    const pointOf = (e: { clientX: number; clientY: number }): [number, number] => {
      const rect = canvas.getBoundingClientRect()
      return [e.clientX - rect.left, e.clientY - rect.top]
    }
    const hitAt = (px: number, py: number): number => nodeAt(scene, camera, px, py, near)

    type DragEvent = D3DragEvent<HTMLCanvasElement, unknown, DragSubject>
    // Null for a press beside every node: d3-drag then starts nothing, and
    // the pan has the press (its types don't say so).
    const subjectAt = (event: DragEvent): DragSubject | null => {
      const i = hitAt(event.x, event.y)
      if (i === -1) return null
      const node = simNodes[i]!
      return { x: (node.x ?? 0) * camera.k + camera.x, y: (node.y ?? 0) * camera.k + camera.y, node }
    }
    const dragBehavior = d3Drag<HTMLCanvasElement, unknown, DragSubject>()
      .container(canvas)
      .subject(subjectAt as unknown as (event: DragEvent) => DragSubject)
      .on('start', (event: DragEvent) => {
        dragStartX = event.x
        dragStartY = event.y
        didMove = false
        draggingId = event.subject.node.id
      })
      .on('drag', (event: DragEvent) => {
        const d = event.subject.node
        const [wx, wy] = toWorld(event.x, event.y)
        if (!didMove && (Math.abs(event.x - dragStartX) > 3 || Math.abs(event.y - dragStartY) > 3)) {
          didMove = true
          setTooltip(null)
          applyHover(d.id)
          // The layout as it stood, for the drag's undo step: asked before
          // the drag's own save, so it answers first.
          layoutBefore = localDataService.getGraphPositions()
          simRef.current?.stop()
          if (!repinOnEnd) snapshotPositions()
        }
        if (!didMove) return
        d.x = d.fx = wx
        d.y = d.fy = wy
        d.vx = 0
        d.vy = 0
        ticked = true
        requestFrame()
      })
      .on('end', (event: DragEvent) => {
        const d = event.subject.node
        draggingId = null
        if (didMove) {
          const [wx, wy] = toWorld(event.x, event.y)
          // The pointer is on the node it let go of.
          const src = event.sourceEvent as MouseEvent | undefined
          if (src) {
            hovered = { node: d, x: src.clientX, y: src.clientY, previewing: false }
            setTooltip({ node: d, pageX: src.clientX, pageY: src.clientY })
          }
          setHovered(indexOf.get(d.id) ?? -1)
          applyHover(d.id)
          d.fx = wx
          d.fy = wy
          // The dragged node is saved now; the rest save where they settle.
          void localDataService.saveGraphPositions([{ nodeId: d.id, x: wx, y: wy }])
          // One undo step puts the layout back as it was before the drag.
          const asked = layoutBefore
          layoutBefore = null
          if (asked !== null) {
            void asked.then((before) => historyStore.run({ kind: 'graphPositions', before, after: null }))
          }
          // The layout finds the node's new place. Mid-reflow (a switch or
          // a slider still settling) the visible nodes are free already,
          // and the reflow goes on.
          if (!repinOnEnd || anchorsOn) {
            loosenNeighbourhood(d)
            loosenNear(d, wx, wy)
            anchorsOn = true
          }
          repinOnEnd = true
          const layout = simRef.current
          layout?.alpha(Math.max(layout.alpha(), 0.3)).alphaTarget(0).restart()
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

    // The hover highlight (lib/graph-canvas.ts): the hovered node, its
    // neighbours and the edges between them rise above two veils in the
    // canvas colour, and the veils fade in over the rest of the graph; what
    // rose fades into its highlight colours on top. The dim fades in over
    // `base` and out over `slow`, and so do the colours. Leaving the
    // highlight for another node's, an element goes under the veil at
    // once, in its rest colour; leaving it for none, it fades back to that
    // colour above the veil, and goes under once the veil is gone.
    const nodeTweens = new Map<number, Tween>()
    const edgeTweens = new Map<number, Tween>()
    let dimTween: Tween | null = null
    let dimTarget = 0
    function tweenValue(tw: Tween, now: number): number {
      if (tw.duration <= 0) return tw.to
      const p = Math.min(1, Math.max(0, (now - tw.start) / tw.duration))
      return tw.from + (tw.to - tw.from) * ease(p)
    }
    function retarget(
      raised: Map<number, RaisedState>,
      tweens: Map<number, Tween>,
      keep: Set<number>,
      leavingForAnother: boolean,
      now: number,
    ) {
      for (const [i, state] of raised) {
        if (keep.has(i)) continue
        if (leavingForAnother) {
          raised.delete(i)
          tweens.delete(i)
        } else if (state.lit) {
          state.lit = false
          tweens.set(i, { from: state.t, to: 0, start: now, duration: paints.motionSlow })
        }
      }
      for (const i of keep) {
        const state = raised.get(i)
        if (state) {
          if (!state.lit) {
            state.lit = true
            tweens.set(i, { from: state.t, to: 1, start: now, duration: paints.motionBase })
          }
        } else {
          raised.set(i, { lit: true, t: 0 })
          tweens.set(i, { from: 0, to: 1, start: now, duration: paints.motionBase })
        }
      }
    }
    function applyHover(hoveredId: string | null) {
      cancelHover()
      const now = performance.now()
      const nodes = new Set<number>()
      const edges = new Set<number>()
      const h = hoveredId === null ? undefined : indexOf.get(hoveredId)
      if (h !== undefined) {
        nodes.add(h)
        for (const nid of adjacency.get(hoveredId!) ?? []) {
          const i = indexOf.get(nid)
          if (i !== undefined) nodes.add(i)
        }
        for (let e = 0; e < simEdges.length; e++) {
          if (scene.source[e] === h || scene.target[e] === h) edges.add(e)
        }
      }
      retarget(scene.raisedNodes, nodeTweens, nodes, h !== undefined, now)
      retarget(scene.raisedEdges, edgeTweens, edges, h !== undefined, now)
      const target = h !== undefined ? 1 : 0
      if (target !== dimTarget || (dimTween === null && scene.dim !== target)) {
        dimTarget = target
        dimTween = { from: scene.dim, to: target, start: now, duration: target === 1 ? paints.motionBase : paints.motionSlow }
      }
      requestFrame()
    }
    // Moves every fade on; true while any still runs. Once the veils are
    // gone, what rose and went out goes back under them.
    function advanceFades(now: number): boolean {
      let running = false
      if (dimTween !== null) {
        if (now - dimTween.start >= dimTween.duration) {
          scene.dim = dimTween.to
          dimTween = null
        } else {
          scene.dim = tweenValue(dimTween, now)
          running = true
        }
      }
      const advance = (raised: Map<number, RaisedState>, tweens: Map<number, Tween>) => {
        for (const [i, tw] of tweens) {
          const state = raised.get(i)
          if (!state) {
            tweens.delete(i)
            continue
          }
          if (now - tw.start >= tw.duration) {
            state.t = tw.to
            tweens.delete(i)
          } else {
            state.t = tweenValue(tw, now)
            running = true
          }
        }
      }
      advance(scene.raisedNodes, nodeTweens)
      advance(scene.raisedEdges, edgeTweens)
      if (dimTween === null && scene.dim === 0) {
        for (const [i, state] of scene.raisedNodes) if (!state.lit) scene.raisedNodes.delete(i)
        for (const [e, state] of scene.raisedEdges) if (!state.lit) scene.raisedEdges.delete(e)
      }
      return running
    }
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

    // The pointer on the canvas: a change of the node under it runs what
    // entering and leaving a node's element ran. A hovered tag ring thickens.
    let hoveredIndex = -1
    function setHovered(i: number) {
      if (i === hoveredIndex) return
      hoveredIndex = i
      scene.hoveredNode = i
      canvas.classList.toggle('is-over-node', i !== -1)
      requestFrame()
    }
    function enterNode(n: SimNode, ev: PointerEvent) {
      const previewing = ev.altKey && n.kind === 'block'
      hovered = { node: n, x: ev.clientX, y: ev.clientY, previewing }
      hoverSoon(n.id, HOVER_DELAY_MS)
      if (previewing) showPreview(n.id, ev.clientX, ev.clientY)
    }
    function moveOnNode(n: SimNode, ev: PointerEvent) {
      if (hovered) hovered = { ...hovered, x: ev.clientX, y: ev.clientY }
      if (ev.altKey && n.kind === 'block') {
        if (hovered) hovered.previewing = true
        showPreview(n.id, ev.clientX, ev.clientY)
        return
      }
      moveTooltip(ev.clientX, ev.clientY)
    }
    function leaveNode() {
      hovered = null
      setTooltip(null)
      schedulePreviewHide()
      hoverSoon(selectedId, LEAVE_DELAY_MS)
    }
    function onPointerMove(e: PointerEvent) {
      if (draggingId !== null) return
      const [px, py] = pointOf(e)
      const i = hitAt(px, py)
      if (i !== hoveredIndex) {
        if (hoveredIndex !== -1) leaveNode()
        setHovered(i)
        if (i !== -1) enterNode(simNodes[i]!, e)
      } else if (i !== -1) {
        moveOnNode(simNodes[i]!, e)
      }
    }
    function onPointerLeave() {
      if (draggingId !== null) return
      if (hoveredIndex === -1) return
      leaveNode()
      setHovered(-1)
    }
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    // Where each label shows (lib/graph-labels.ts): the zoom from which it
    // has room, per node in simNodes order, Infinity for a hidden node and
    // one outside the placed region. The painter reads each label's opacity
    // from it at the frame's zoom. Placed for the nodes on screen and half a
    // screen around them (EA14c, docs/plans/ea14-the-graph-at-a-million.md),
    // each read against the sites within its reach, so a region's zooms are
    // the ones a placement of every node finds; against the nodes' current
    // positions and what the switches show, the most connected node's label
    // first. A pan or a zoom out past the region places it again.
    let lastPlaced = 0
    // Each placement's number: one placed off the window's thread lands
    // only when no placement began after it asked.
    let placement = 0
    // Placements asked of the thread and not yet answered.
    let away = 0
    interface WorldBox {
      x0: number
      y0: number
      x1: number
      y1: number
    }
    interface Region {
      /** Nodes by index, most important first, and their sites. */
      nodes: number[]
      sites: LabelSite[]
      /** 1 for a node whose zoom is placed. */
      targets: Uint8Array
      box: WorldBox
    }
    // The world box whose nodes' zooms are placed; null when none are.
    let placedBox: WorldBox | null = null
    // A region of up to this many sites is placed at once as the camera
    // reaches past the last; a larger one on the thread.
    const SITES_AT_ONCE = 4_000
    // Below the floor no label shows: from this factor short of it, the
    // labels are placed ahead of the zoom that shows them.
    const LABEL_LOOKAHEAD = 2
    const reachNow = () => labelReach(tuningRef.current.fadeZoom, maxR * tuningRef.current.nodeSize)
    function screenBox(): WorldBox {
      const { w, h } = viewSize()
      const { k, x, y } = camera
      return { x0: -x / k, y0: -y / k, x1: (w - x) / k, y1: (h - y) / k }
    }
    const inBox = (b: WorldBox, x: number, y: number, mx = 0, my = 0) =>
      x >= b.x0 - mx && x <= b.x1 + mx && y >= b.y0 - my && y <= b.y1 + my
    // The nodes in `box`, placed against the sites within reach of it.
    function labelRegion(box: WorldBox): Region {
      const reach = reachNow()
      const nodes: number[] = []
      for (let i = 0; i < simNodes.length; i++) {
        if (scene.hidden[i] !== 0) continue
        if (inBox(box, simNodes[i]!.x ?? 0, simNodes[i]!.y ?? 0, reach.x, reach.y)) nodes.push(i)
      }
      nodes.sort((a, b) => scene.rank[a]! - scene.rank[b]!)
      const targets = new Uint8Array(nodes.length)
      const nodeSize = tuningRef.current.nodeSize
      const sites = nodes.map((i, at): LabelSite => {
        measureNode(i)
        const x = simNodes[i]!.x ?? 0
        const y = simNodes[i]!.y ?? 0
        targets[at] = inBox(box, x, y) ? 1 : 0
        return { x, y, r: scene.r[i]! * nodeSize, width: scene.width[i]!, lines: scene.lines[i]!.length }
      })
      return { nodes, sites, targets, box }
    }
    // The screen and half a screen around it.
    function cameraRegion(): Region {
      const s = screenBox()
      const mx = (s.x1 - s.x0) / 2
      const my = (s.y1 - s.y0) / 2
      return labelRegion({ x0: s.x0 - mx, y0: s.y0 - my, x1: s.x1 + mx, y1: s.y1 + my })
    }
    const wantsPlacing = () => !scene.alwaysLabels && camera.k * LABEL_LOOKAHEAD >= scene.fadeZoom
    // Whether every label that can reach the screen has its zoom placed.
    function covered(): boolean {
      if (placedBox === null) return false
      const s = screenBox()
      const reach = reachNow()
      return inBox(placedBox, s.x0 - reach.x, s.y0 - reach.y) && inBox(placedBox, s.x1 + reach.x, s.y1 + reach.y)
    }
    function landZooms(region: Region, zooms: Float64Array) {
      scene.labelZoom.fill(Infinity)
      region.nodes.forEach((i, at) => {
        if (region.targets[at] !== 0) scene.labelZoom[i] = zooms[at]!
      })
      placedBox = region.box
      requestFrame()
    }
    // A placement for the camera where it is: at once (`now`, where a
    // gesture asks for labels in its first frame: the graph's open, a
    // switch, a slider), off the window's thread (`away`, while the layout
    // moves and at its end, so the frames go on meanwhile,
    // lib/graph-label-worker.ts), or at once while the region is small
    // (`camera`, a pan or a zoom out past the last region).
    function place(how: 'now' | 'away' | 'camera') {
      lastPlaced = performance.now()
      const asked = ++placement
      if (!wantsPlacing()) {
        scene.labelZoom.fill(Infinity)
        placedBox = null
        return
      }
      const region = cameraRegion()
      const floor = tuningRef.current.fadeZoom
      if (how === 'now' || (how === 'camera' && region.sites.length <= SITES_AT_ONCE)) {
        landZooms(region, labelZooms(region.sites, floor, region.targets))
        return
      }
      away++
      void labelZoomsAway(region.sites, floor, region.targets.slice()).then(zooms => {
        away--
        if (!alive || asked !== placement) return
        landZooms(region, zooms)
      })
    }
    const placeLabels = () => place('now')
    const placeLabelsAway = () => place('away')
    // One node's zoom, from the sites around it, wherever it stands: "Show
    // in graph" zooms in until its label is in.
    function zoomOfNode(i: number): number {
      const x = simNodes[i]!.x ?? 0
      const y = simNodes[i]!.y ?? 0
      const region = labelRegion({ x0: x, y0: y, x1: x, y1: y })
      const at = region.nodes.indexOf(i)
      if (at === -1) return Infinity
      return labelZooms(region.sites, tuningRef.current.fadeZoom, region.targets)[at]!
    }
    applySwitchesRef.current = () => {
      applyVisibility()
      layer.visibilityChanged()
      placeLabels()
    }

    // The canvas's backing store follows the container and the display.
    let storeW = 0
    let storeH = 0
    function fitCanvas(): GraphViewport {
      const { w, h } = viewSize()
      const dpr = window.devicePixelRatio || 1
      const sw = Math.round(w * dpr)
      const sh = Math.round(h * dpr)
      if (sw !== storeW || sh !== storeH) {
        storeW = sw
        storeH = sh
        canvas.width = sw
        canvas.height = sh
      }
      return { width: w, height: h, dpr }
    }
    function paint(now: number) {
      frame = 0
      // Hidden, nothing is painted; the show paints what changed meanwhile.
      if (!alive || !shownRef.current) return
      if (ticked) {
        ticked = false
        syncPositions()
        layer.placesChanged()
        // The first paint places the labels. While the layout runs they
        // follow a few times a second, and the simulation's end places them
        // for good, off the window's thread: right after Reset layout, at
        // 2,500 nodes, each placement held the window a third of a second
        // and the dots moved in jumps (your report, 2026-11-09). With the
        // camera at or below the floor no label shows (`labelOpacity`), nor
        // with every label shown, so a run there places none until its end.
        // A drag moves one node, and its release places them again.
        if (lastPlaced === 0) placeLabels()
        else if (draggingId === null && camera.k > scene.fadeZoom && !scene.alwaysLabels && away === 0 && now - lastPlaced > 400) {
          placeLabelsAway()
        }
        if (followId !== null) centerOn(followId)
      }
      if (lastPlaced !== 0 && away === 0 && wantsPlacing() && !covered()) place('camera')
      // Every label shows: those that can reach the screen are measured.
      if (scene.alwaysLabels) {
        const s = screenBox()
        const reach = reachNow()
        for (let i = 0; i < simNodes.length; i++) {
          if (scene.hidden[i] === 0 && inBox(s, scene.x[i]!, scene.y[i]!, reach.x, reach.y)) measureNode(i)
        }
      }
      const fading = advanceFades(now)
      const view = fitCanvas()
      layer.draw(camera, view, paints)
      paintOverlay(ctx, scene, camera, view, { paints, channels })
      auditFrame()
      if (fading) requestFrame()
    }
    const resizeObserver = new ResizeObserver(() => requestFrame())
    resizeObserver.observe(container)
    // A theme or an appearance colour lands on the root (`data-theme`, its
    // inline custom properties) or comes from the system: the paints
    // resolve again.
    const themeObserver = new MutationObserver(() => repaint())
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    const scheme = window.matchMedia('(prefers-color-scheme: dark)')
    scheme.addEventListener('change', repaint)
    // A label face still loading measures with its fallback: measure again
    // once it is in.
    if (document.fonts.status !== 'loaded') {
      void document.fonts.ready.then(() => {
        if (!alive) return
        forgetMeasures()
        placeLabels()
      })
    }

    const canvasSel = select<HTMLCanvasElement, unknown>(canvas)

    const zoomBehavior: ZoomBehavior<HTMLCanvasElement, unknown> = d3Zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([GRAPH_ZOOM_MIN, GRAPH_ZOOM_MAX])
      .filter(event => {
        // Wheel input is ours (see `onWheel` below): d3's wheel handler zooms
        // on every scroll, which turns a two-finger swipe into a zoom.
        if (event.type === 'wheel') return false
        // The middle button pans from anywhere, a node included: d3-drag
        // takes only the left one.
        if (event.type === 'mousedown' && event.button === 1) return true
        // Block pan-drags that originate on a node so node-drag wins.
        if (event.type === 'mousedown' || event.type === 'touchstart') {
          const [px, py] = pointOf(event.type === 'touchstart' ? event.touches[0] : event)
          if (hitAt(px, py) !== -1) return false
        }
        return !event.ctrlKey && !event.button
      })
      .on('zoom', event => {
        // A pan or a zoom of the user's ends a "Show in graph" follow.
        if (event.sourceEvent) followId = null
        const t = event.transform
        camera = { k: t.k, x: t.x, y: t.y }
        zoomScale = t.k
        // Persist the camera so re-mounting the section restores pan/zoom.
        // Captures programmatic transforms too (fit-to-viewport, focus,
        // search) — they all flow through this handler via zoom.transform.
        persistedGraphState.camera = { k: t.k, x: t.x, y: t.y }
        requestFrame()
      })
    canvasSel.call(zoomBehavior)
    canvasSel.call(dragBehavior)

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
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewSize().h : 1
      const dx = e.deltaX * unit
      const dy = e.deltaY * unit
      const point = pointOf(e)
      if (e.ctrlKey || e.metaKey) {
        // Pinch deltas are small and frequent; a mouse wheel with ⌘ sends
        // ~100px steps. Clamp so one wheel notch is a comfortable zoom.
        const step = Math.max(-50, Math.min(50, dy))
        zoomBehavior.scaleBy(canvasSel, Math.pow(2, -step * 0.01), point)
        return
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        const k = zoomTransform(canvas).k
        zoomBehavior.translateBy(canvasSel, -dx / k, 0)
        return
      }
      const ticks = wheelTicks(e)
      if (ticks !== 0) {
        zoomBehavior.scaleBy(canvasSel, Math.pow(1.18, ticks), point)
        return
      }
      const step = Math.max(-50, Math.min(50, dy))
      zoomBehavior.scaleBy(canvasSel, Math.pow(2, -step * 0.01), point)
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })

    // Empty-canvas click clears the sticky selection. We track pointer down/up
    // ourselves so we don't clear after a pan-drag ends — d3-zoom doesn't emit
    // a click for that, but the browser still does.
    let bgPointerDown: { x: number; y: number; onNode: boolean } | null = null
    function onBgPointerDown(e: PointerEvent) {
      // Only a left click clears the selection.
      if (e.button !== 0) return
      const [px, py] = pointOf(e)
      bgPointerDown = {
        x: e.clientX,
        y: e.clientY,
        onNode: hitAt(px, py) !== -1,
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
    canvas.addEventListener('pointerdown', onBgPointerDown)
    canvas.addEventListener('pointerup', onBgPointerUp)
    // A middle press pans (the zoom filter above) and takes no default
    // action, such as autoscroll where the platform has it. On mousedown:
    // cancelling the pointerdown would hold back the mousedown d3-zoom pans
    // from.
    function onMiddleDown(e: MouseEvent) {
      if (e.button === 1) e.preventDefault()
    }
    canvas.addEventListener('mousedown', onMiddleDown)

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
    // Sidebar-aware: the graph is `position: fixed; inset: 0` so the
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
      const { w, h } = viewSize()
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
      // Centre on the available rect's midpoint, not the canvas's midpoint.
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
    canvasSel.call(zoomBehavior.transform, initialTransform)

    // Expose an imperative refit so the panel's "Zoom to fit" can re-run the
    // bbox computation against current node positions.
    fitToViewportRef.current = () => {
      canvasSel.call(zoomBehavior.transform, computeFitTransformFor(simNodes))
    }

    // "Show in graph": the node in the middle of the view, zoomed in until
    // its label is fully in (or closer, if the view already is), selected
    // as a click selects it, so its connections light up; and its focus
    // ring for a few seconds. We tolerate the focus id not matching any
    // visible node — it just means the block isn't currently in the graph.
    let focusClearTimer: number | null = null
    // The node "Show in graph" keeps in the middle while the layout settles
    // (`centerOn`); a pan or a zoom of the user's lets go of it.
    let followId: string | null = null
    function centerOn(id: string) {
      const target = simNodesById.get(id)
      if (!target) return
      // Where the label is fully in: its own room, or the floor where it
      // has none.
      const own = zoomOfNode(indexOf.get(id)!)
      const floor = tuningRef.current.fadeZoom
      const kLabel = labelFullZoom(Number.isFinite(own) ? own : floor, floor)
      const k = Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, zoomScale, kLabel))
      const { w, h } = viewSize()
      const insets = getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const t = zoomIdentity.translate(cx - k * (target.x ?? 0), cy - k * (target.y ?? 0)).scale(k)
      canvasSel.call(zoomBehavior.transform, t)
    }
    function clearFocusHighlight() {
      if (focusClearTimer != null) {
        clearTimeout(focusClearTimer)
        focusClearTimer = null
      }
      scene.focusedNode = -1
      requestFrame()
    }
    applyFocusRef.current = (id) => {
      clearFocusHighlight()
      if (!id) return
      const i = indexOf.get(id)
      if (i === undefined) return
      centerOn(id)
      // The layout may still be moving the node: the camera follows it until
      // the simulation ends, or until a pan or a zoom of the user's.
      followId = sim.alpha() >= sim.alphaMin() ? id : null
      clearPendingClick()
      selectedId = id
      applyHover(id)
      scene.focusedNode = i
      focusClearTimer = window.setTimeout(clearFocusHighlight, 4000)
      requestFrame()
    }

    // In-graph search: highlight matches, dim everything else, frame the
    // viewport around the match bbox. Empty match set clears the highlight
    // and leaves the camera where it is.
    applySearchRef.current = (ids) => {
      if (ids.size === 0) {
        scene.matches = null
        requestFrame()
        return
      }
      // Clear the focus highlight if both are active — search wins.
      clearFocusHighlight()
      const matched = new Set<number>()
      const matchedNodes: SimNode[] = []
      for (const id of ids) {
        const i = indexOf.get(id)
        if (i === undefined) continue
        matched.add(i)
        matchedNodes.push(simNodes[i]!)
      }
      scene.matches = matched
      if (matchedNodes.length > 0) {
        canvasSel.call(zoomBehavior.transform, computeFitTransformFor(matchedNodes, 2.5))
      }
      requestFrame()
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

    // A tick marks the positions as moved; the next frame copies them in.
    sim.on('tick', () => {
      ticked = true
      requestFrame()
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
          if (Math.hypot(n.x - restX[i]!, n.y - restY[i]!) > 0.5) {
            positions.set(n.id, { x: n.x, y: n.y })
          }
        }
      }
      ticked = true
      // The labels have their places: the followed node gets its last
      // centring at the zoom its label needs, so it waits for them.
      if (followId !== null) {
        placeLabels()
        centerOn(followId)
        followId = null
      } else {
        placeLabelsAway()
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
      scene.fadeZoom = t.fadeZoom
      scene.nodeSize = t.nodeSize
      scene.linkWidth = t.linkWidth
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

    // Hidden, the Graph rests (E3, docs/efficiency-audit.md): a layout still
    // settling stops where it stands, and no frame is painted. It ran on
    // after the view hid, at 100,000 blocks for minutes. Shown again, the
    // layout goes on from there, and a frame paints what changed meanwhile.
    let resting = false
    function rest(hidden: boolean) {
      if (hidden) {
        if (!resting && sim.alpha() >= sim.alphaMin()) {
          sim.stop()
          resting = true
        }
        if (frame !== 0) {
          cancelAnimationFrame(frame)
          frame = 0
        }
        return
      }
      if (resting) {
        resting = false
        sim.restart()
      }
      requestFrame()
    }
    restRef.current = rest

    // The scene as drawn, for probes and specs.
    function snapshot(): GraphSnapshot {
      syncPositions()
      for (let i = 0; i < simNodes.length; i++) measureNode(i)
      const { k, x: tx, y: ty } = camera
      const m = screenMeasures(k, scene.nodeSize)
      return {
        camera: { ...camera },
        settling: !resting && sim.alpha() >= sim.alphaMin(),
        dim: scene.dim,
        hovered: hoveredIndex === -1 ? null : simNodes[hoveredIndex]!.id,
        searching: scene.matches !== null,
        nodes: simNodes.map((n, i) => {
          const sx = scene.x[i]! * k + tx
          const sy = scene.y[i]! * k + ty
          const sr = scene.r[i]! * m.s
          const raised = scene.raisedNodes.get(i)
          const box = labelBox(scene, i, sx, sy, sr, m)
          return {
            id: n.id,
            kind: n.kind,
            tag: n.tag ?? null,
            x: scene.x[i]!,
            y: scene.y[i]!,
            sx,
            sy,
            sr,
            hidden: scene.hidden[i] !== 0,
            lit: raised?.lit ?? false,
            raised: raised !== undefined,
            match: scene.matches?.has(i) ?? false,
            focused: scene.focusedNode === i,
            fill: scene.fill[i]!,
            fillHi: scene.fillHi[i]!,
            label: {
              lines: scene.lines[i]!,
              opacity: scene.alwaysLabels ? 1 : labelOpacity(k, scene.labelZoom[i]!, scene.fadeZoom),
              px: m.px,
              ...box,
            },
          }
        }),
        edges: simEdges.map((e, i) => ({
          source: edgeEndpoints[i]!.sourceId,
          target: edgeEndpoints[i]!.targetId,
          kind: e.kind,
          hidden: scene.edgeHidden[i] !== 0,
          lit: scene.raisedEdges.get(i)?.lit ?? false,
          stroke: scene.stroke[i]!,
          stops: scene.stroke[i] === null ? [scene.stopA[i]!, scene.stopB[i]!] : null,
        })),
      }
    }
    const probeHost = container as HTMLDivElement & { __graph?: () => GraphSnapshot }
    probeHost.__graph = snapshot
    requestFrame()

    return () => {
      alive = false
      sim.stop()
      simRef.current = null
      fitToViewportRef.current = null
      applyFocusRef.current = null
      applySearchRef.current = null
      applySwitchesRef.current = null
      applyTintsRef.current = null
      applyTuningRef.current = null
      reflowRef.current = null
      restRef.current = null
      delete probeHost.__graph
      if (tuneTimer !== 0) window.clearTimeout(tuneTimer)
      if (focusClearTimer != null) clearTimeout(focusClearTimer)
      if (frame) cancelAnimationFrame(frame)
      clearPendingClick()
      cancelHover()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      scheme.removeEventListener('change', repaint)
      canvasSel.on('.zoom', null)
      canvasSel.on('.drag', null)
      window.removeEventListener('keydown', onAltDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('pointerdown', onBgPointerDown)
      canvas.removeEventListener('pointerup', onBgPointerUp)
      canvas.removeEventListener('mousedown', onMiddleDown)
      canvas.classList.remove('is-over-node')
      glCanvas.removeEventListener('webglcontextlost', onContextLost)
      glCanvas.removeEventListener('webglcontextrestored', onContextRestored)
      layer.dispose()
    }
  }, [data, simNodes, simEdges, openBlock, navigateToTag, showPreview, schedulePreviewHide, moveTooltip, buildTick])

  // A colour picked while the graph is open tints the scene again, the
  // simulation untouched. The build effect tints what it makes itself, so a
  // rebuild for any reason paints coloured from its first frame.
  useEffect(() => {
    applyTintsRef.current?.()
  }, [tagColors, simNodes, simEdges])

  // Apply / clear the focus highlight whenever the prop or the underlying
  // simulation changes. Depends on simNodes so a graph rebuild re-applies
  // the focus to the freshly-built scene.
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
    if (node.day) setShowDays(true)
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
              <Switch checked={showTags} onChange={(on) => {
                reflowOnToggle.current = true
                setShowTags(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show untagged</span>
              <Switch checked={showUntagged} onChange={(on) => {
                reflowOnToggle.current = true
                setShowUntagged(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show days</span>
              <Switch checked={showDays} onChange={(on) => {
                reflowOnToggle.current = true
                setShowDays(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Always show labels</span>
              <Switch checked={alwaysShowLabels} onChange={setAlwaysShowLabels} />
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
      <canvas ref={glCanvasRef} className="graph-gl" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className="graph-canvas"
        role="img"
        aria-label={data ? `Graph of ${data.nodes.length} nodes and ${data.edges.length} edges` : 'Graph'}
      />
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
