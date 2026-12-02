import { displayTagName, GRAPH_EDGE_SUPERTAG, GRAPH_NODE_DAY, GRAPH_NODE_OPTION, GRAPH_NODE_TAG } from '@aleph/shared'
import { pointerTooltipAt } from '../lib/pointer-tooltip.js'
import { TextInput } from './buttons/TextInput.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { drag as d3Drag, type D3DragEvent } from 'd3-drag'
import { select } from 'd3-selection'
import { zoom as d3Zoom, zoomIdentity, zoomTransform, type ZoomBehavior } from 'd3-zoom'
import { nodeRadiusFor } from '../lib/graph-node-size.js'
import type { GraphEdgeKind, GraphNodeKind } from '@aleph/shared'
import { useGraphData } from '../hooks/useGraphData.js'
import type { GraphShape } from '../lib/held-graph.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { TagChip } from './TagChip.js'
import { useTagColors } from '../hooks/useTagColors.js'
import { auditFrame } from '../lib/audit.js'
import { chromeInset } from '../lib/chrome.js'
import { tagTintVar } from '../lib/tag-tint.js'
import {
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  LABEL_GAP_EM,
  LABEL_LINE_EM,
  LABEL_MAX_LINES,
  LABEL_MAX_WIDTH_PX,
  LABEL_MIN_ZOOM,
  LABEL_REF_PX,
  labelFullZoom,
  labelNeeds,
  labelOpacity,
  labelReach,
  labelScreenPx,
  labelZooms,
  nodeScreenScale,
  wrapLabel,
  type LabelSite,
} from '../lib/graph-labels.js'
import { labelPlacementAway } from '../lib/graph-label-worker.js'
import { paintOverlay } from '../lib/graph-canvas.js'
import { GraphLayer, type GraphLod } from '../lib/graph-gl.js'
import { buildGridAway } from '../lib/graph-grid-worker.js'
import { GpuLayout, type LayoutForces } from '../lib/graph-layout.js'
import { settleNodes, type LabelBoxes, type SettleForces } from '../lib/graph-settle.js'
import { loosenedBy as dropLoosens } from '../lib/graph-drop.js'
import { settleAway, type SettleTick } from '../lib/graph-settle-worker.js'
import { placeLevel, type LayoutLevels } from '../lib/graph-levels.js'
import { levelsAway } from '../lib/graph-levels-worker.js'
import { LOCAL_DEPTH, LOCAL_DEPTHS, localShape, seedLocal, type LocalDepth, type LocalShape } from '../lib/graph-local.js'
import { tokenMs } from '../lib/css-tokens.js'
import { nodeAt, type NearPlaces } from '../lib/graph-hit.js'
import { ColorChannels, cubicBezier, resolveGraphPaints, type GraphPaints } from '../lib/graph-paints.js'
import {
  NO_PAINT,
  clearPalette,
  createScene,
  paintId,
  paintOf,
  screenMeasures,
  type GraphCamera,
  type GraphScene,
  type GraphViewport,
  type RaisedState,
} from '../lib/graph-scene.js'
import { GraphNodePreview } from './GraphNodePreview.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import '../styles/graph.css'
import { Icon } from './Icon.js'
import { Switch } from './buttons/Switch.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { TagIcon } from './BulletShape.js'
import { Button } from './buttons/Button.js'
import { EmptyState } from './EmptyState.js'

// The graph is drawn on two canvases (docs/plans/graph-canvas.md;
// docs/plans/ea14-the-graph-at-a-million.md, EA14c). The build effect keeps
// the layout, the drag, the zoom, the hover timing and the click rules,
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
  /** The level of detail the last frame took (EA14c, part 6). */
  lod: GraphLod
  nodes: Array<{
    id: string
    kind: GraphNodeKind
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
    kind: GraphEdgeKind
    hidden: boolean
    lit: boolean
    /** A solid edge's stroke at rest, or null for a gradient edge. */
    stroke: string | null
    /** A gradient edge's stops at rest. */
    stops: [string, string] | null
  }>
}

/** A node's seed (EA14d, part 3: by its slot, the window holding no id): murmur3's finaliser. */
function slotHash(slot: number): number {
  let h = (slot ^ 0x9e3779b9) >>> 0
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** A block with no tag: a calendar day too. */
const isMuted = (shape: GraphShape, i: number): boolean => shape.kind[i] !== GRAPH_NODE_TAG && shape.tag[i]! < 0

/** The node's tag's name: a block's first tag, a tag node's own; null for none. */
const tagName = (shape: GraphShape, i: number): string | null => (shape.tag[i]! < 0 ? null : (shape.tags[shape.tag[i]!] ?? null))

/** What the switches hide. */
/** The card's switches. */
interface Visibility {
  showTags: boolean
  showOptions: boolean
  showUntagged: boolean
  showDays: boolean
}

function hiddenBy(shape: GraphShape, i: number, v: Visibility): boolean {
  const kind = shape.kind[i]
  return (
    (!v.showTags && kind === GRAPH_NODE_TAG) ||
    (!v.showOptions && kind === GRAPH_NODE_OPTION) ||
    (!v.showUntagged && isMuted(shape, i)) ||
    (!v.showDays && kind === GRAPH_NODE_DAY)
  )
}

/** The switches that hide node `i`, by their names on the card, in the card's order. */
function hidingSwitches(shape: GraphShape, i: number, v: Visibility): string[] {
  const kind = shape.kind[i]
  const out: string[] = []
  if (!v.showTags && kind === GRAPH_NODE_TAG) out.push('Show tags')
  if (!v.showOptions && kind === GRAPH_NODE_OPTION) out.push('Show options')
  if (!v.showUntagged && isMuted(shape, i)) out.push('Show untagged')
  if (!v.showDays && kind === GRAPH_NODE_DAY) out.push('Show days')
  return out
}

const SWITCH_ORDER = ['Show tags', 'Show options', 'Show untagged', 'Show days']

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** A local graph's shape (EA14e), where the map's is the whole graph's. */
const isLocal = (shape: GraphShape): shape is LocalShape => 'focus' in shape

/**
 * The local graph's room for labels (EA14e, your answer of 2026-11-13: every
 * label readable at any depth): its settle keeps each node apart from the
 * others with its label as one box (`LabelBoxes`), as the label stands on
 * screen at zoom 1, this many times over: a label fades in from where it
 * has room to a fifth further in (`labelOpacity`), so each is fully in from
 * zoom 1.
 */
const LABEL_ROOM = 1.2
/** Past this many nodes a local graph's labels come in by zoom, as the map's do: a screen holds no more. */
const ROOM_MOST = 400
/** The repulsion in a local graph with room for its labels, of the map's: the boxes keep the nodes apart, and the neighbourhood packs. */
const LOCAL_CHARGE = 0.3

/** Why a local graph is built: a new focus, a new depth or switch, or a write. */
type LocalWhy = 'fresh' | 'reflow' | 'keep'

/** A node's radius, by its links alone, tagged or not (`lib/graph-node-size.ts`). */
function nodeRadius(shape: GraphShape, i: number): number {
  return nodeRadiusFor(shape.degree[i]!)
}

// A node with no place and no placed neighbour starts on a disc sized to the
// graph, by its slot's hash: the first layout spreads it from there (EA14d).
// The disc a window's size gave a million nodes no room.
function seedPosition(hash: number, count: number): { x: number; y: number } {
  const angle = ((hash & 0xffff) / 0xffff) * Math.PI * 2
  const radius = Math.sqrt(((hash >>> 16) & 0xffff) / 0xffff) * Math.max(200, Math.sqrt(count) * 18)
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

// The layout (EA14d, docs/plans/ea14-the-graph-at-a-million.md). cosmos.gl
// on the GPU moves the whole graph (lib/graph-layout.ts): a first layout, a
// flipped switch, a force slider. Today's d3-force settles a neighbourhood
// on a thread of its own (lib/graph-settle.ts): a drag's release, and an
// open that finds a few nodes new beside placed ones.
/** New nodes a neighbourhood's settle places at an open; past it, the whole graph's layout. */
const LOCAL_MOST = 2_000
/** How warm each run starts, and its steps from an alpha of 1 to cosmos.gl's floor. */
const FIRST_RUN = { alpha: 1, decay: 300 }
const REFLOW_RUN = { alpha: 0.6, decay: 200 }
const TUNE_RUN = { alpha: 0.3, decay: 150 }
/** Places saved a call at a time, so a first layout's million don't go as one message. */
const SAVE_BATCH = 20_000

/**
 * The tuning's forces in cosmos.gl's terms, tuned to measures (part 1d, your
 * answer of 2026-11-11; docs/plans/ea14-the-graph-at-a-million.md): at
 * today's sliders, cosmos.gl's repulsion 32 spreads showoff's graph as wide
 * as today's layout, its linked neighbours nearer than today's; each link's
 * rest length is the same, where cosmos.gl's default varies it by up to a
 * fifth. Then a finish parts the discs it leaves piled up (`FINISH`).
 */
function cosmosForces(t: GraphTuning, decay: number): LayoutForces {
  return {
    linkDistance: t.linkDistance,
    linkSpring: t.linkForce / 0.4,
    repulsion: (t.repelForce / 7.3) * 32,
    gravity: 0.1 + t.centreForce,
    centre: 0,
    friction: 0.85,
    decay,
    collision: 1,
    padding: 3,
    linkVariation: [1, 1],
  }
}

/**
 * The whole graph's run ends with a finish on a thread of its own: cosmos.gl
 * gives the arrangement, and today's d3-force settles it, a run from full
 * warmth. cosmos.gl's repulsion is approximate at close range and its
 * collision sees a few nodes a cell, so discs pile up where nodes are dense
 * (42% of showoff's covered by another, where today's layout covers 1.5%);
 * finished, the layout beats today's on every measure (docs/plans/
 * ea14-the-graph-at-a-million.md, part 1d), in 0.6 s at showoff's size.
 * Today's forces cost about a second a tick at 100,000 nodes: past
 * `fullMost` the finish is the collision alone, a hundred ticks, its pairs
 * found by a grid (lib/graph-settle.ts): 2.1 s at 100,000 nodes, 28 s at a
 * million (EA14d, part 6), where d3's quadtree took 30 s and five minutes.
 */
const FINISH = { alpha: 1, fullMost: 50_000, ticks: 100, pad: 1 }

/**
 * The first layout in levels (EA14d, part 4; lib/graph-levels.ts), past this
 * many shown nodes and none placed: a summary of a few thousand first, each
 * level after about eight times as many. Below it a first layout is one run,
 * as showoff's is, where the forces were tuned (part 1d). At 100,000 nodes
 * the shape shows at 1.5 s where one run took 10.4 s, and the runs end at
 * 7.0 s, its linked neighbours nearer and its tag groups further apart.
 */
const LEVELS_FROM = 20_000
/** A level after the first: warm enough to spread its new nodes, its 90 steps a third of a first layout's. */
const LEVEL_RUN = { alpha: 0.5, decay: 100 }

/**
 * A whole layout's phases timed in advance, for the badge's progress: a run
 * of cosmos.gl's, four steps a frame where they're cheap, 0.65 µs a node a
 * step where they aren't (EA14d, part 4, at 100,000 and a million); the
 * finish, 0.28 µs a node a tick (the collision alone, 0.21 at 100,000 and
 * 0.28 at a million, part 6), 3.4 today's forces (showoff's, 74 ticks from
 * full warmth).
 */
function runMs(count: number, run: { alpha: number; decay: number }): number {
  const steps = (run.decay * Math.log(Math.max(run.alpha, 0.0011) / 1e-3)) / Math.log(1e3)
  return steps * Math.max(1000 / 60 / 4, count * 0.00065)
}
function finishMs(count: number): number {
  return count <= FINISH.fullMost ? 74 * count * 0.0034 : FINISH.ticks * count * 0.00028
}
/** The badge names the whole layout once it has run this long. */
const LAYING_OUT_AFTER_MS = 300
/**
 * A first layout is named; another whole layout only when it's expected to
 * take this long: a reflow at showoff's size moves for about 1.4 s, its
 * nodes travelling, and a badge flashing at each switch would be noise.
 */
const NAMED_FROM_MS = 3_000

/** The tuning's forces for a neighbourhood's settle: today's d3-force. */
function settleForces(t: GraphTuning): SettleForces {
  return {
    linkDistance: t.linkDistance,
    linkStrength: t.linkForce,
    charge: -30 * t.repelForce,
    distanceMax: Math.max(400, t.linkDistance * 2),
    collidePad: 3,
  }
}

interface TooltipState {
  kind: GraphNodeKind
  tag: string | null
  /** A block's every tag, in its row's order; the node keeps its first alone, for its colour. */
  tags: string[]
  label: string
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
  i: number
}

// GraphView is unmounted when the user navigates away from the section, so
// plain component state evaporates on every visit. The panel's state, the
// search query and the camera are kept at module scope, so coming back to
// the section restores them for the session. The four switches and the
// panel open or closed are kept on this computer too (localStorage, beside
// the tuning), so a relaunch, rebuilt or not, brings them back as you left
// them (your Inbox, 2026-11-16); the search, the camera and the local
// graph start fresh at each launch.
interface GraphSwitches {
  panelOpen: boolean
  showTags: boolean
  showOptions: boolean
  showUntagged: boolean
  showDays: boolean
}
const DEFAULT_SWITCHES: GraphSwitches = {
  panelOpen: true,
  // Off on first load (TASKS.md, 2026-09-30): the graph opens on the nodes
  // and their links, and the tag rings come in when asked for.
  showTags: false,
  // A fixed field's options, off as the tags are (your answer, 2026-11-12,
  // docs/plans/graph-values.md): terminado joins every done row.
  showOptions: false,
  showUntagged: true,
  // The calendar's days, on until you leave them out (your Inbox, 2026-10-28).
  showDays: true,
}
const SWITCHES_KEY = 'graph-switches'
function loadSwitches(): GraphSwitches {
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
    // Unreadable or unavailable; the defaults stand.
  }
  return switches
}
// The tuning sliders (TASKS.md, 2026-10-01): the graph's constants, exposed
// Obsidian-style while their values are being chosen, and probably removed
// once they settle. `fadeZoom` is the zoom below which no label shows; the
// rest are the layout's forces and the drawing's sizes. The defaults are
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
// `force`: the slider changes the layout, so moving it re-settles the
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
  ...loadSwitches(),
  searchQuery: '',
  camera: null as { k: number; x: number; y: number } | null,
  tuning: loadTuning(),
  // The local graph (EA14e): on or off, its focus by id and slot, its depth,
  // and its own camera; `camera` stays the map's.
  local: { on: false, focus: null as LocalFocus | null, depth: LOCAL_DEPTH as LocalDepth },
  localCamera: null as { k: number; x: number; y: number } | null,
}

/** The local graph's focus: its node's id, and the slot the window holds it by. */
interface LocalFocus {
  id: string
  slot: number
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
  const { data, names, loading, error } = useGraphData(shown)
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
  // Imperative hook the build effect populates so the panel can call
  // "Zoom to fit" without forcing the whole effect to re-run.
  const fitToViewportRef = useRef<(() => void) | null>(null)
  // Imperative APIs exported by the build effect: apply focus highlight +
  // neighborhood zoom; apply search highlight + fit-to-matches. Set inside
  // the build effect, called from outer effects keyed on the relevant state.
  // A node is its index in the shape (EA14d, part 3), -1 for none.
  const applyFocusRef = useRef<((i: number) => void) | null>(null)
  const applySearchRef = useRef<((matches: Set<number>, searching: boolean) => void) | null>(null)
  // Applies the switches to the scene and places the labels again: a
  // hidden node makes no room and takes none.
  const applySwitchesRef = useRef<(() => void) | null>(null)
  // Resolves the tag colours into the scene's paints again (a colour
  // picked while the graph is open).
  const applyTintsRef = useRef<(() => void) | null>(null)
  const { byName: tagColors } = useTagColors()
  // The latest map, for the build effect: it tints what it makes without
  // depending on the map, which would rebuild the scene on a colour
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
  // "imperative tick" the layout already uses below.
  const tooltipElRef = useRef<HTMLDivElement>(null)
  const moveTooltip = useCallback((x: number, y: number) => {
    const el = tooltipElRef.current
    if (!el) return
    // On the side with room near the window's edges (lib/pointer-tooltip.ts).
    const at = pointerTooltipAt(x, y, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight })
    el.style.left = `${at.left}px`
    el.style.top = `${at.top}px`
  }, [])
  // Placed once it holds its words and has its size, before the frame paints.
  useLayoutEffect(() => {
    if (tooltip !== null) moveTooltip(tooltip.pageX, tooltip.pageY)
  }, [tooltip, moveTooltip])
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
  const [showOptions, setShowOptions] = useState(() => persistedGraphState.showOptions)
  const [showUntagged, setShowUntagged] = useState(() => persistedGraphState.showUntagged)
  const [showDays, setShowDays] = useState(() => persistedGraphState.showDays)
  const [searchQuery, setSearchQuery] = useState(() => persistedGraphState.searchQuery)
  // The tuning sliders (module comment above). The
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
  const visibilityRef = useRef<Visibility>({ showTags, showOptions, showUntagged, showDays })

  // Mirror panel state into the module-level cache so the next mount of
  // this component restores what the user left behind, and the switches
  // into localStorage for the next launch (module comment above). Camera
  // transform is mirrored from inside the d3-zoom handler in the build effect.
  useEffect(() => {
    const switches: GraphSwitches = { panelOpen, showTags, showOptions, showUntagged, showDays }
    Object.assign(persistedGraphState, switches)
    try {
      localStorage.setItem(SWITCHES_KEY, JSON.stringify(switches))
    } catch {
      // Nowhere to keep them; the session still has them.
    }
  }, [panelOpen, showTags, showOptions, showUntagged, showDays])
  useEffect(() => { persistedGraphState.searchQuery = searchQuery }, [searchQuery])

  // The local graph (EA14e, docs/plans/ea14-the-graph-at-a-million.md): the
  // switch, its focus and its depth. The build effect reads what it needs
  // through refs, and says through them what it shows.
  const [localOn, setLocalOn] = useState(() => persistedGraphState.local.on)
  const [localFocus, setLocalFocus] = useState<LocalFocus | null>(() => persistedGraphState.local.focus)
  const [localDepth, setLocalDepth] = useState<LocalDepth>(() => persistedGraphState.local.depth)
  useEffect(() => {
    persistedGraphState.local = { on: localOn, focus: localFocus, depth: localDepth }
  }, [localOn, localFocus, localDepth])
  const localOnRef = useRef(localOn)
  localOnRef.current = localOn
  const localFocusRef = useRef(localFocus)
  localFocusRef.current = localFocus
  // Why the next local graph is built (`LocalWhy`): a write's, unless a gesture says otherwise.
  const localWhyRef = useRef<LocalWhy>('keep')
  // The picture a scene leaves as the next is built, faded out over `quick`
  // or `slow`: what leaves the picture fades rather than vanishing. A local
  // graph always leaves one, at `quick` unless a gesture asks otherwise.
  const pictureRef = useRef<'quick' | 'slow' | null>(null)
  // When the last picture has faded: a local graph's travel starts then.
  const pictureEndsRef = useRef(0)
  const pictureCanvasRef = useRef<HTMLCanvasElement>(null)
  // The places of the scene built last, by slot, as they stand: where a
  // local graph's nodes start.
  const lastSceneRef = useRef<{ indexOf: Int32Array; x: Float64Array; y: Float64Array } | null>(null)
  // Whether the scene showing is a local graph's.
  const sceneLocalRef = useRef(false)
  // The map's last scene: its shape, its places as they stand, and which of
  // them are saved, for the map's return on the same shape.
  const mapSceneRef = useRef<{ shape: GraphShape; x: Float64Array; y: Float64Array; saved: Uint8Array } | null>(null)
  // The selected node's slot in the scene showing, null for none (the build effect's).
  const selectionRef = useRef<(() => number | null) | null>(null)
  // The last focus: selected on the map as the local graph leaves, and centred if off screen.
  const returnToRef = useRef<number | null>(null)
  /** The local graph around `next`: from the map, or from another focus. */
  const focusOn = useCallback((next: LocalFocus) => {
    const now = localFocusRef.current
    if (sceneLocalRef.current && now?.slot === next.slot && now.id === next.id) return
    // Entering, the local graph starts where the map's camera stands.
    if (!sceneLocalRef.current) persistedGraphState.localCamera = persistedGraphState.camera
    localWhyRef.current = 'fresh'
    pictureRef.current = 'quick'
    setLocalOn(true)
    setLocalFocus(next)
  }, [])
  const focusOnSlot = useCallback((slot: number) => {
    void names.want([slot]).then(() => {
      const id = names.id(slot)
      if (id !== undefined) focusOn({ id, slot })
    })
  }, [names, focusOn])
  // A click on a node with the switch on (the build effect's).
  const focusOnSlotRef = useRef(focusOnSlot)
  focusOnSlotRef.current = focusOnSlot
  const turnLocal = (on: boolean) => {
    if (on) {
      const slot = selectionRef.current?.() ?? null
      if (slot !== null) focusOnSlot(slot)
      else setLocalOn(true)
      return
    }
    if (sceneLocalRef.current) {
      pictureRef.current = 'slow'
      returnToRef.current = localFocus?.slot ?? null
    }
    setLocalOn(false)
    setLocalFocus(null)
  }
  const pickDepth = (depth: LocalDepth) => {
    if (depth === localDepth) return
    if (sceneLocalRef.current) {
      localWhyRef.current = 'reflow'
      pictureRef.current = 'quick'
    }
    setLocalDepth(depth)
  }
  // The focus's name, for the card's line.
  const [focusLabel, setFocusLabel] = useState<string | null>(null)
  useEffect(() => {
    if (localFocus === null) {
      setFocusLabel(null)
      return
    }
    let current = true
    const { slot } = localFocus
    void names.want([slot]).then(() => {
      if (current) setFocusLabel(names.label(slot) ?? null)
    })
    return () => {
      current = false
    }
  }, [localFocus, names, data])
  // A switch flipped: the map reflows in place; a local graph walks again and re-settles.
  const switchFlipped = () => {
    reflowOnToggle.current = true
    if (sceneLocalRef.current) {
      localWhyRef.current = 'reflow'
      pictureRef.current = 'quick'
    }
  }

  // A switch applies to the scene without re-running the build effect: the
  // scene is expensive to rebuild.
  useEffect(() => {
    visibilityRef.current = { showTags, showOptions, showUntagged, showDays }
    applySwitchesRef.current?.()
    // Only a switch the user flipped re-arranges; "Show in graph" turning
    // one on quietly must not re-lay the graph out under them.
    if (reflowOnToggle.current) {
      reflowOnToggle.current = false
      reflowRef.current?.()
    }
  }, [showTags, showOptions, showUntagged, showDays])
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

  // Node places are no undo step (2026-11-12, at your word): Reset layout
  // asks first, since nothing brings the places back.
  const [askingReset, setAskingReset] = useState(false)
  // A whole layout under way, for the badge: how far it has come in percent,
  // once it has run `LAYING_OUT_AFTER_MS`; null otherwise (EA14d, part 4).
  const [layingOut, setLayingOut] = useState<number | null>(null)
  // What the badge shows of it: the last percent, fading out over `quick`
  // once the layout ends (motion rule 4).
  const [layingOutShown, setLayingOutShown] = useState<{ percent: number; leaving: boolean } | null>(null)
  useEffect(() => {
    if (layingOut !== null) {
      setLayingOutShown({ percent: layingOut, leaving: false })
      return
    }
    setLayingOutShown(shown => (shown === null ? null : { ...shown, leaving: true }))
    const timer = window.setTimeout(() => setLayingOutShown(null), tokenMs('--motion-quick'))
    return () => window.clearTimeout(timer)
  }, [layingOut])
  const handleResetLayout = async () => {
    setAskingReset(false)
    await localDataService.clearGraphPositions()
    bump(['graph'])
  }
  const handleZoomToFit = () => {
    fitToViewportRef.current?.()
  }

  // The local graph's shape (lib/graph-local.ts): walked again as the graph,
  // the focus, the depth or a switch changes. Null while the map shows: the
  // switch off, no focus picked, or the focus's node gone.
  const local = useMemo<LocalShape | null>(() => {
    if (!localOn || localFocus === null || !data) return null
    const i = localFocus.slot < data.indexOf.length ? data.indexOf[localFocus.slot]! : -1
    if (i < 0) return null
    const v = { showTags, showOptions, showUntagged, showDays }
    return localShape(data, i, localDepth, j => !hiddenBy(data, j, v))
  }, [localOn, localFocus, localDepth, data, showTags, showOptions, showUntagged, showDays])
  // What the scene is built from: the local graph's shape, or the whole graph's.
  const graph: GraphShape | null = local ?? data
  // A focus whose node went, or whose slot another node took, leaves the
  // local graph for the map, the switch still on.
  useEffect(() => {
    if (!localOn || localFocus === null || !data) return
    const { slot, id } = localFocus
    if (slot >= data.indexOf.length || data.indexOf[slot]! < 0) {
      setLocalFocus(null)
      return
    }
    let current = true
    void names.want([slot]).then(() => {
      const now = names.id(slot)
      if (current && now !== undefined && now !== id) setLocalFocus(null)
    })
    return () => {
      current = false
    }
  }, [data, localOn, localFocus, names])

  // Where each node starts: its saved place; else beside its placed
  // neighbours, so a node new to the graph lands by its cluster, where the
  // neighbourhood's settle (every placed node held) has the warmth to
  // finish it; else on the seed's disc. A local graph's nodes start where
  // the scene showing has them (`seedLocal`): on the map as it opens, in
  // the last local graph after.
  const seeded = useMemo(() => {
    if (!graph) return null
    if (isLocal(graph)) {
      const last = lastSceneRef.current
      const seeds = seedLocal(
        graph,
        slot => {
          const i = last !== null && slot < last.indexOf.length ? last.indexOf[slot]! : -1
          return i < 0 ? null : [last!.x[i]!, last!.y[i]!]
        },
        slotHash,
        tuningRef.current.linkDistance,
      )
      return { x: seeds.x, y: seeds.y, placed: seeds.known }
    }
    const data = graph
    const n = data.slots.length
    const x = new Float64Array(n)
    const y = new Float64Array(n)
    const placed = new Uint8Array(n)
    // The map back from a local graph, on the shape it left (EA14e): its
    // scene's places, which its layout saved since the shape was made. A
    // shape keeps the places it was made with, and a part that moves only
    // places makes none.
    const left = mapSceneRef.current?.shape === data ? mapSceneRef.current : null
    for (let i = 0; i < n; i++) {
      if (left !== null && left.saved[i] !== 0) {
        placed[i] = 1
        x[i] = left.x[i]!
        y[i] = left.y[i]!
      } else if (!Number.isNaN(data.x[i]!) && !Number.isNaN(data.y[i]!)) {
        placed[i] = 1
        x[i] = data.x[i]!
        y[i] = data.y[i]!
      }
    }
    for (let i = 0; i < n; i++) {
      if (placed[i] !== 0) continue
      // At the centroid of its placed neighbours, with a little jitter so
      // several new nodes linked to one neighbour don't stack.
      let sx = 0
      let sy = 0
      let count = 0
      for (let k = data.firstNeighbour[i]!; k < data.firstNeighbour[i + 1]!; k++) {
        const j = data.neighbours[k]!
        if (placed[j] === 0) continue
        sx += data.x[j]!
        sy += data.y[j]!
        count++
      }
      const hash = slotHash(data.slots[i]!)
      if (count > 0) {
        x[i] = sx / count + ((hash & 0xff) / 0xff - 0.5) * 40
        y[i] = sy / count + (((hash >>> 8) & 0xff) / 0xff - 0.5) * 40
        continue
      }
      const seed = seedPosition(hash, n)
      x[i] = seed.x
      y[i] = seed.y
    }
    return { x, y, placed }
  }, [graph])

  // "Find a node" (EA14c): the main process finds the nodes by the one
  // search rule (services/graph-find.ts), asked again as the graph changes;
  // the window lights those the switches show, by slot, and keeps the last
  // answer's until the next lands. A hidden node would take the camera to
  // nothing.
  const [found, setFound] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => {
    if (searchQuery.trim().length === 0) {
      setFound(new Set())
      return
    }
    let current = true
    void localDataService.findGraphNodes(searchQuery).then((answer) => {
      if (current) setFound(new Set(answer.slots))
    })
    return () => {
      current = false
    }
  }, [searchQuery, data])
  const searching = searchQuery.trim().length > 0
  // In a local graph, of its nodes: the walk took only what the switches show, and the focus.
  const searchMatches = useMemo<Set<number>>(() => {
    const out = new Set<number>()
    if (!searching || !graph) return out
    const v = { showTags, showOptions, showUntagged, showDays }
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? graph.indexOf[slot]! : -1
      if (i >= 0 && (isLocal(graph) || !hiddenBy(graph, i, v))) out.add(i)
    }
    return out
  }, [found, searching, graph, showTags, showOptions, showUntagged, showDays])
  // What a search finds that the switches all hide, and which switches: the
  // card says so under the field, and the view stays off them (your Inbox,
  // 2026-11-15). A local graph's walk took only what the switches show.
  const searchHidden = useMemo<{ slots: number[]; switches: string[] } | null>(() => {
    if (!searching || !graph || isLocal(graph) || searchMatches.size > 0) return null
    const v = { showTags, showOptions, showUntagged, showDays }
    const slots: number[] = []
    const switches = new Set<string>()
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? graph.indexOf[slot]! : -1
      if (i < 0) continue
      slots.push(slot)
      for (const s of hidingSwitches(graph, i, v)) switches.add(s)
    }
    return slots.length === 0 ? null : { slots, switches: SWITCH_ORDER.filter((s) => switches.has(s)) }
  }, [found, searching, graph, searchMatches, showTags, showOptions, showUntagged, showDays])
  // The one hidden match's name, read by slot as the focus's is.
  const [hiddenLabel, setHiddenLabel] = useState<string | null>(null)
  const hiddenSlot = searchHidden !== null && searchHidden.slots.length === 1 ? searchHidden.slots[0]! : null
  useEffect(() => {
    setHiddenLabel(null)
    if (hiddenSlot === null) return
    let current = true
    void names.want([hiddenSlot]).then(() => {
      if (current) setHiddenLabel(names.label(hiddenSlot) ?? null)
    })
    return () => {
      current = false
    }
  }, [hiddenSlot, names, data])

  // Build / rebuild the scene and its layout when data changes. The
  // canvas is painted imperatively, a frame at a time, so React never pays
  // for a tick, a zoom frame or a hover. A node is its index in the shape,
  // in slot order; its id and label are read by slot as they're needed
  // (EA14d, part 3, lib/graph-names.ts).
  useEffect(() => {
    if (!graph || !seeded || graph.slots.length === 0) return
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
    const gpuCanvas: HTMLCanvasElement = glCanvas
    const context = canvas.getContext('2d')
    if (!context) return
    const ctx: CanvasRenderingContext2D = context
    const shape: GraphShape = graph
    // A local graph (EA14e): its focus, and why it's built, which says what moves.
    const localView = isLocal(shape) ? shape : null
    const why = localWhyRef.current
    localWhyRef.current = 'keep'
    sceneLocalRef.current = localView !== null
    let alive = true
    // The camera framing a local graph as it settles (`frameStep`).
    let framing = false

    // The view's size, read live: the window may have been resized since
    // the build, and the fit and the centring have to use what is there.
    const viewSize = () => ({
      w: container.clientWidth || 800,
      h: container.clientHeight || 600,
    })

    const n = shape.slots.length
    const m = shape.source.length
    const isTag = (i: number) => shape.kind[i] === GRAPH_NODE_TAG
    // What the switches hide, for the forces and the drag: a hidden node
    // holds its spot, pinned, and exerts nothing (applyVisibilityToForces).
    // A local graph's walk took only what they show, and its focus whatever
    // they say, with every edge between them.
    const isHidden = (i: number) => localView === null && hiddenBy(shape, i, visibilityRef.current)

    // The scene: the nodes and edges as the painter reads them, by index.
    const scene: GraphScene = createScene(n, m, tuningRef.current.fadeZoom)
    if (localView !== null) {
      scene.more.set(localView.more)
      scene.focusedNode = localView.focus
    }
    // Where the next local graph's nodes start: these places, as they move.
    lastSceneRef.current = { indexOf: shape.indexOf, x: scene.x, y: scene.y }
    // Edges that touch an untagged block go with the "Show untagged"
    // switch, tag edges with "Show tags", an option's with "Show options",
    // and a day's with "Show days".
    const mutedEdge = new Uint8Array(m)
    const optionEdge = new Uint8Array(m)
    const dayEdge = new Uint8Array(m)
    for (let i = 0; i < n; i++) {
      scene.r[i] = nodeRadius(shape, i)
      scene.tag[i] = isTag(i) ? 1 : 0
    }
    // The labels' order of importance: the most connected node first, as
    // its radius says, then by index.
    Int32Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => scene.r[b]! - scene.r[a]! || a - b)
      .forEach((i, at) => { scene.rank[i] = at })
    let maxR = 0
    for (let i = 0; i < n; i++) maxR = Math.max(maxR, scene.r[i]!)
    scene.source.set(shape.source)
    scene.target.set(shape.target)
    for (let e = 0; e < m; e++) {
      const a = shape.source[e]!
      const b = shape.target[e]!
      scene.dashed[e] = shape.edgeKind[e] === GRAPH_EDGE_SUPERTAG ? 1 : 0
      if (isMuted(shape, a) || isMuted(shape, b)) mutedEdge[e] = 1
      if (shape.kind[a] === GRAPH_NODE_OPTION || shape.kind[b] === GRAPH_NODE_OPTION) optionEdge[e] = 1
      if (shape.kind[a] === GRAPH_NODE_DAY || shape.kind[b] === GRAPH_NODE_DAY) dayEdge[e] = 1
    }
    /** Each neighbour of node `i`, once. */
    function eachNeighbour(i: number, visit: (j: number) => void) {
      for (let k = shape.firstNeighbour[i]!; k < shape.firstNeighbour[i + 1]!; k++) visit(shape.neighbours[k]!)
    }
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
      for (let i = 0; i < n; i++) {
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
    // The scene holds the places (EA14d): the layout writes them there, and
    // the grid's drift follows.
    function placesMoved() {
      if (gridX === null || near === null) return
      let drift = 0
      for (let i = 0; i < n; i++) {
        drift = Math.max(drift, Math.abs(scene.x[i]! - gridX[i]!), Math.abs(scene.y[i]! - gridY![i]!))
      }
      near.drift = drift
      if (drift > near.grid.cell / 2) askGrid()
    }
    scene.x.set(seeded.x)
    scene.y.set(seeded.y)
    askGrid()
    // A first layout in levels (EA14d, part 4): a node whose level hasn't
    // come is out of the drawing, the hover, the labels and the runs, and so
    // are its edges.
    let waitingFor: Uint8Array | null = null
    function applyVisibility() {
      const { showTags, showOptions, showUntagged, showDays } = visibilityRef.current
      const waits = waitingFor
      for (let i = 0; i < n; i++) scene.hidden[i] = isHidden(i) || (waits !== null && waits[i] !== 0) ? 1 : 0
      const switched = localView === null
      for (let e = 0; e < m; e++) {
        scene.edgeHidden[e] =
          (switched && scene.dashed[e] !== 0 && !showTags) ||
          (switched && optionEdge[e] !== 0 && !showOptions) ||
          (switched && mutedEdge[e] !== 0 && !showUntagged) ||
          (switched && dayEdge[e] !== 0 && !showDays) ||
          (waits !== null && (waits[scene.source[e]!] !== 0 || waits[scene.target[e]!] !== 0))
            ? 1
            : 0
      }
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
      // A run of the whole graph's went with the context: it ends where the
      // window's copy last read it.
      layout.restored()
      if (moving === 'whole') endMoving()
      requestFrame()
    }
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    glCanvas.addEventListener('webglcontextrestored', onContextRestored)
    // Each colour by its index in the scene's palette (`paintId`), each tag's
    // tint resolved once: a node's and an edge's are indices, read by index.
    function applyTints() {
      const tagColors = tagColorsRef.current
      clearPalette(scene)
      const inkMuted = paintId(scene, paints.inkMuted)
      const inkFaint = paintId(scene, paints.inkFaint)
      const inkGhost = paintId(scene, paints.inkGhost)
      const accent = paintId(scene, paints.accent)
      const rule = paintId(scene, paints.ruleStrong)
      // Each tint in use, once; each tag's, by the tag's index: two tags of
      // one colour share it.
      const tints: { tint: number; disc: number; stop: number }[] = []
      const tintByName = new Map<string, number>()
      const tintOfTag = shape.tags.map(tag => {
        const name = tagColors.get(tag)
        const tint = name ? paints.tints.get(name) : undefined
        if (!name || !tint) return -1
        let k = tintByName.get(name)
        if (k === undefined) {
          k = tints.length
          tints.push({ tint: paintId(scene, tint.tint), disc: paintId(scene, tint.disc), stop: paintId(scene, tint.stop) })
          tintByName.set(name, k)
        }
        return k
      })
      const tintOf = new Int32Array(n)
      for (let i = 0; i < n; i++) {
        const t = shape.tag[i]!
        const tagged = t >= 0 && t < shape.tags.length
        const k = tagged ? tintOfTag[t]! : -1
        tintOf[i] = k
        if (k >= 0) {
          scene.fill[i] = isTag(i) ? tints[k]!.tint : tints[k]!.disc
          scene.fillHi[i] = tints[k]!.tint
        } else {
          scene.fill[i] = isTag(i) ? inkMuted : tagged ? inkFaint : inkGhost
          scene.fillHi[i] = accent
        }
      }
      for (let e = 0; e < m; e++) {
        const a = tintOf[scene.source[e]!]!
        const b = tintOf[scene.target[e]!]!
        if (a === b) {
          // Both untinted: the edge's grey, lifting to the accent. Both one
          // tint: that tint's stop.
          scene.stroke[e] = a < 0 ? rule : tints[a]!.stop
          scene.strokeHi[e] = a < 0 ? accent : tints[a]!.tint
          continue
        }
        // The ends differ. An untagged end runs from the edge's own grey and
        // lifts to the accent, as an untinted edge does.
        scene.stroke[e] = NO_PAINT
        scene.strokeHi[e] = NO_PAINT
        scene.stopA[e] = a < 0 ? rule : tints[a]!.stop
        scene.stopB[e] = b < 0 ? rule : tints[b]!.stop
        scene.stopAHi[e] = a < 0 ? accent : tints[a]!.tint
        scene.stopBHi[e] = b < 0 ? accent : tints[b]!.tint
      }
      layer.paintsChanged()
      requestFrame()
    }
    // Hidden, a change of colour only marks the paints stale, and the show
    // resolves them (`rest`): a drag on a Settings colour strip changes the
    // root's colours every frame, and the kept Graph behind the page
    // resolving its paints at each step held the drag to a few frames a
    // second (2026-11-22).
    let paintsStale = false
    function repaint() {
      if (!alive) return
      if (!shownRef.current) {
        paintsStale = true
        return
      }
      paintsStale = false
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
    // needs its widest line. Measured at LABEL_REF_PX once a placement
    // first needs it and its name is read (EA14d, part 3): a label's width
    // scales with its font size, and the font size is all the zoom changes.
    // `known` is 1 for a node whose lines and width are its own label's.
    const known = new Uint8Array(n)
    let measureLabel: ((s: string) => number) | null = null
    let measureTagLabel: ((s: string) => number) | null = null
    function measurer(bold: boolean): (s: string) => number {
      const font = `${bold ? paints.semibold : 'normal'} ${LABEL_REF_PX}px ${paints.family}`
      return s => {
        ctx.font = font
        return ctx.measureText(s).width
      }
    }
    function measureOf(i: number): (s: string) => number {
      measureLabel ??= measurer(false)
      measureTagLabel ??= measurer(true)
      return isTag(i) ? measureTagLabel : measureLabel
    }
    /** Whether node `i`'s label is read and measured; measured now if it's read. */
    function measureNode(i: number): boolean {
      if (known[i] !== 0) return true
      const label = names.label(shape.slots[i]!)
      if (label === undefined) return false
      const measure = measureOf(i)
      const lines = wrapLabel(label, measure)
      // A busy node's count, a line of its own under its label (EA14e).
      if (scene.more[i]! > 0) lines.push(`+${scene.more[i]}`)
      scene.lines[i] = lines
      scene.width[i] = Math.max(...lines.map(measure))
      known[i] = 1
      return true
    }
    // Every label measured again as it is next needed: a face that loaded.
    function forgetMeasures() {
      known.fill(0)
      measureLabel = null
      measureTagLabel = null
    }
    // Every node's id and label, as a probe's snapshot reads them (`snapshot`,
    // below): kept apart, so the placement reads only what it needs. A slot's
    // node is the scene's for its life, so a forget leaves its id, and its
    // label is read again at the next snapshot.
    const probeNames = new Map<number, { id: string; label: string }>()
    const probeStale = new Set<number>()
    // A change set renamed a node, or gave its slot to another: its label is
    // read again, and the labels are placed again.
    const offForget = names.onForget(slots => {
      if (!alive) return
      let any = false
      for (const slot of slots) {
        const i = slot < shape.indexOf.length ? shape.indexOf[slot]! : -1
        if (i < 0) continue
        known[i] = 0
        scene.lines[i] = ['']
        scene.labelZoom[i] = Infinity
        probeStale.add(slot)
        any = true
      }
      if (any && lastPlaced !== 0) {
        placedBox = null
        requestFrame()
      }
    })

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
    let dragging = -1

    // A drag moves its node alone: the rest of the graph holds still under
    // it, a layout still settling too, and nothing happens until the press
    // moves. On release the layout finds the node's new place: its
    // neighbourhood loosens, a neighbour nearly free and a neighbour's
    // neighbour anchored softly to where it stood, and whatever lies under
    // the drop loosens too, so collision pushes it out from under — a node
    // never comes to rest on top of another. The rest of the graph holds
    // (anchoring it instead let one drag slide the whole cloud ~14 units on
    // showoff.org, and the layout is the user's to keep). The neighbourhood
    // settles (`localRun`), and what moved is saved: the node dragged and
    // those under the drop as their own places, the rest as layout (E84).
    // Your report,
    // 2026-11-09: neighbours that followed the pointer wobbled under it for
    // the whole drag; the simulation ran under the drag since 2026-10-01,
    // when a drag that left the layout alone could drop a node on top of
    // another. Mid-reflow, the reflow goes on with the node set down where
    // it was dropped.
    /** What a drop of `from` at (x, y) loosens (lib/graph-drop.ts): the nodes it frees, and those under it. */
    const loosenedBy = (from: number, x: number, y: number) => {
      const reach = (nodeRadius(shape, from) + 34) * tuningRef.current.nodeSize
      return dropLoosens({ x: scene.x, y: scene.y, count: n, hidden: isHidden, eachNeighbour }, from, { x, y, reach }, LOCAL_MOST)
    }

    // Places saved by slot (EA14d, part 3), as of the change set the shape
    // holds: the main process keeps none for a slot another node took since.
    // A run of the whole graph's are its layout, which the shared document
    // never holds; a drag's are each node's own (part 5). A drop's settle
    // names those placed by hand (`hand`, E84): they are saved as their own,
    // and the rest as layout, but a node that holds a place of its own.
    function savePlaces(nodes: readonly number[], whole = false, hand?: ReadonlySet<number>) {
      // A local graph's places are its own (EA14e): kept in the scene for
      // the next local graph to start from, and never saved.
      if (localView !== null) return
      for (let at = 0; at < nodes.length; at += SAVE_BATCH) {
        const batch = nodes.slice(at, at + SAVE_BATCH)
        void localDataService.saveGraphPlaces({
          seq: shape.seq,
          slots: batch.map(i => shape.slots[i]!),
          x: batch.map(i => scene.x[i]!),
          y: batch.map(i => scene.y[i]!),
          ...(whole ? { whole: true as const } : {}),
          ...(hand !== undefined && !whole ? { hand: batch.filter(i => hand.has(i)).map(i => shape.slots[i] ?? -1) } : {}),
        })
      }
    }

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
      return { x: scene.x[i]! * camera.k + camera.x, y: scene.y[i]! * camera.k + camera.y, i }
    }
    const dragBehavior = d3Drag<HTMLCanvasElement, unknown, DragSubject>()
      .container(canvas)
      .subject(subjectAt as unknown as (event: DragEvent) => DragSubject)
      .on('start', (event: DragEvent) => {
        dragStartX = event.x
        dragStartY = event.y
        didMove = false
        dragging = event.subject.i
      })
      .on('drag', (event: DragEvent) => {
        const i = event.subject.i
        const [wx, wy] = toWorld(event.x, event.y)
        if (!didMove && (Math.abs(event.x - dragStartX) > 3 || Math.abs(event.y - dragStartY) > 3)) {
          didMove = true
          setTooltip(null)
          applyHover(i)
          holdLayout()
        }
        if (!didMove) return
        scene.x[i] = wx
        scene.y[i] = wy
        layer.placesChanged()
        ticked = true
        requestFrame()
      })
      .on('end', (event: DragEvent) => {
        const i = event.subject.i
        dragging = -1
        if (didMove) {
          const [wx, wy] = toWorld(event.x, event.y)
          // The pointer is on the node it let go of.
          const src = event.sourceEvent as MouseEvent | undefined
          if (src) {
            hovered = { i, x: src.clientX, y: src.clientY, previewing: false }
            showTooltip(i)
          }
          setHovered(i)
          applyHover(i)
          scene.x[i] = wx
          scene.y[i] = wy
          layer.placesChanged()
          // The dragged node is saved now; the rest save where they settle.
          savePlaces([i])
          // The layout finds the node's new place. Mid-reflow (a switch or
          // a slider still settling) the visible nodes are free already: the
          // node is set down in it, and the reflow goes on.
          if (moving === 'whole') {
            layout.place(i, wx, wy)
            layout.release()
            // Saved where it was set down: a first layout's later levels hold it there.
            if (saved[i] === 0) {
              saved[i] = 1
              savedCount++
            }
            requestFrame()
          } else {
            const { freed, under } = loosenedBy(i, wx, wy)
            // A drag that stopped an earlier drop's settle keeps what that drop placed.
            placedByHand = new Set([...(placedByHand ?? []), i, ...under])
            localRun(freed, 0.3)
            // The settle ended at once, or never began: nothing waits for the set.
            if (moving !== 'local') placedByHand = null
          }
        } else {
          handleNodeClick(i)
        }
      })

    // Click vs. double-click on a node: single click "sticks" the highlight,
    // double click hoists into the node. d3-drag swallows the synthetic
    // click event, so we can't rely on the browser's native dblclick — we
    // disambiguate by deferring the single-click action ~220ms and
    // cancelling it if a second click on the same node lands first.
    let selected = -1
    selectionRef.current = () => (selected >= 0 && selected < n ? shape.slots[selected]! : null)
    let pendingClick: { i: number; timer: number } | null = null
    const DOUBLE_CLICK_MS = 220

    function clearPendingClick() {
      if (pendingClick) {
        clearTimeout(pendingClick.timer)
        pendingClick = null
      }
    }

    /** Node `i`'s id, read by its slot. */
    async function idOf(i: number): Promise<string | undefined> {
      const slot = shape.slots[i]!
      await names.want([slot])
      return names.id(slot)
    }

    function navigateNode(i: number) {
      if (isTag(i)) {
        const tag = tagName(shape, i)
        if (tag) navigateToTag(tag)
        return
      }
      void idOf(i).then(id => {
        if (alive && id !== undefined) openBlock(id)
      })
    }

    function handleNodeClick(i: number) {
      if (pendingClick && pendingClick.i === i) {
        clearPendingClick()
        navigateNode(i)
        return
      }
      clearPendingClick()
      const timer = window.setTimeout(() => {
        pendingClick = null
        // With the local graph's switch on, a click moves the focus to the
        // node (EA14e): a busy node's links are one click away.
        if (localOnRef.current) {
          if (localView === null || i !== localView.focus) focusOnSlotRef.current(shape.slots[i]!)
          return
        }
        selected = i
        applyHover(i)
      }, DOUBLE_CLICK_MS)
      pendingClick = { i, timer }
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
    function applyHover(h: number) {
      cancelHover()
      const now = performance.now()
      const nodes = new Set<number>()
      const edges = new Set<number>()
      if (h !== -1) {
        nodes.add(h)
        eachNeighbour(h, j => nodes.add(j))
        for (let e = 0; e < m; e++) {
          if (scene.source[e] === h || scene.target[e] === h) edges.add(e)
        }
      }
      retarget(scene.raisedNodes, nodeTweens, nodes, h !== -1, now)
      retarget(scene.raisedEdges, edgeTweens, edges, h !== -1, now)
      const target = h !== -1 ? 1 : 0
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
    function hoverSoon(i: number, delay: number) {
      cancelHover()
      hoverTimer = window.setTimeout(() => {
        hoverTimer = 0
        applyHover(i)
        if (i === -1 || hovered?.i !== i || hovered.previewing || dragging !== -1) return
        showTooltip(i)
      }, delay)
    }
    // The tooltip of the node under the pointer, once its label is read: the
    // hover's delay covers the read, which entering the node starts.
    // A block's tags are read with its label (your Inbox of 2026-11-13: XPTO
    // showed #reunião alone of its two).
    function showTooltip(i: number) {
      const slot = shape.slots[i]!
      const tag = tagName(shape, i)
      const tags = isTag(i) || tag === null
        ? Promise.resolve(tag === null ? [] : [tag])
        : idOf(i).then(id => (id === undefined ? [tag] : localDataService.getBlockTags(id).then(ts => ts.map(t => t.tag), () => [tag])))
      void Promise.all([names.want([slot]), tags]).then(([, all]) => {
        if (!alive || hovered?.i !== i || hovered.previewing || dragging !== -1) return
        setTooltip({
          kind: isTag(i) ? 'tag' : 'block',
          tag,
          tags: all,
          label: names.label(slot) ?? '',
          pageX: hovered.x,
          pageY: hovered.y,
        })
      })
    }
    // The Alt preview of the node under the pointer, once its id is read.
    function previewNode(i: number) {
      void idOf(i).then(id => {
        if (alive && id !== undefined && hovered?.i === i && hovered.previewing) showPreview(id, hovered.x, hovered.y)
      })
    }
    // The node under the pointer, so pressing Alt while already hovering
    // opens the preview without having to move, and whether it has.
    let hovered: { i: number; x: number; y: number; previewing: boolean } | null = null
    function onAltDown(e: KeyboardEvent) {
      // A hover can go stale when the view hides under the pointer: no
      // pointerleave fires, and Alt elsewhere must not open a preview here.
      if (!shownRef.current) return
      if (e.key !== 'Alt' || hovered === null || isTag(hovered.i)) return
      hovered.previewing = true
      previewNode(hovered.i)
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
    function enterNode(i: number, ev: PointerEvent) {
      const previewing = ev.altKey && !isTag(i)
      hovered = { i, x: ev.clientX, y: ev.clientY, previewing }
      // Its name, read while the hover waits.
      void names.want([shape.slots[i]!])
      hoverSoon(i, HOVER_DELAY_MS)
      if (previewing) previewNode(i)
    }
    function moveOnNode(i: number, ev: PointerEvent) {
      if (hovered) {
        hovered.x = ev.clientX
        hovered.y = ev.clientY
      }
      if (ev.altKey && !isTag(i)) {
        if (hovered) hovered.previewing = true
        previewNode(i)
        return
      }
      moveTooltip(ev.clientX, ev.clientY)
    }
    function leaveNode() {
      hovered = null
      setTooltip(null)
      schedulePreviewHide()
      hoverSoon(selected, LEAVE_DELAY_MS)
    }
    function onPointerMove(e: PointerEvent) {
      if (dragging !== -1) return
      const [px, py] = pointOf(e)
      const i = hitAt(px, py)
      if (i !== hoveredIndex) {
        if (hoveredIndex !== -1) leaveNode()
        setHovered(i)
        if (i !== -1) enterNode(i, e)
      } else if (i !== -1) {
        moveOnNode(i, e)
      }
    }
    function onPointerLeave() {
      if (dragging !== -1) return
      if (hoveredIndex === -1) return
      leaveNode()
      setHovered(-1)
    }
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    // Where each label shows (lib/graph-labels.ts): the zoom from which it
    // has room, per node by index, Infinity for a hidden node, one outside
    // the placed region, and one whose label isn't read yet. The painter
    // reads each label's opacity from it at the frame's zoom. Placed for
    // the nodes on screen and half a screen around them (EA14c,
    // docs/plans/ea14-the-graph-at-a-million.md), each read against the
    // sites within its reach, so a region's zooms are the ones a placement
    // of every node finds; against the nodes' current positions and what
    // the switches show, the most connected node's label first. A pan or a
    // zoom out past the region places it again.
    //
    // Labels are read by slot as a placement needs them (EA14d, part 3):
    // an unread one stands at its widest meanwhile, so no label shows where
    // it could stand, and the placement names the labels to read for every
    // label that can show by `NAMES_AHEAD` times the camera's zoom
    // (`labelNeeds`); a small region reads all of its own. Once they're in
    // it places again, and a zoom in past `NAMES_AGAIN` of that asks again.
    let lastPlaced = 0
    // Each placement's number: one placed off the window's thread lands
    // only when no placement began after it asked.
    let placement = 0
    // Placements asked of the thread and not yet answered, and names reads.
    let away = 0
    let reading = 0
    // The zoom the last placement's reads cover.
    let namesZoom = Infinity
    const NAMES_AHEAD = 2
    const NAMES_AGAIN = 1.5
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
      /** 1 for a node whose label is read. */
      read: Uint8Array
      box: WorldBox
    }
    // The world box whose nodes' zooms are placed; null when none are.
    let placedBox: WorldBox | null = null
    // A region of up to this many sites is placed at once as the camera
    // reaches past the last, and reads every label it holds; a larger one
    // is placed on the thread.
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
      for (let i = 0; i < n; i++) {
        if (scene.hidden[i] !== 0) continue
        if (inBox(box, scene.x[i]!, scene.y[i]!, reach.x, reach.y)) nodes.push(i)
      }
      nodes.sort((a, b) => scene.rank[a]! - scene.rank[b]!)
      const targets = new Uint8Array(nodes.length)
      const read = new Uint8Array(nodes.length)
      const nodeSize = tuningRef.current.nodeSize
      const sites = nodes.map((i, at): LabelSite => {
        const x = scene.x[i]!
        const y = scene.y[i]!
        targets[at] = inBox(box, x, y) ? 1 : 0
        const r = scene.r[i]! * nodeSize
        if (!measureNode(i)) return { x, y, r, width: LABEL_MAX_WIDTH_PX, lines: LABEL_MAX_LINES }
        read[at] = 1
        return { x, y, r, width: scene.width[i]!, lines: scene.lines[i]!.length }
      })
      names.touch(nodes.map(i => shape.slots[i]!))
      return { nodes, sites, targets, read, box }
    }
    // The screen and half a screen around it, or a label's reach where that
    // is wider: `covered()` asks the region to hold the screen and the reach
    // around it. Zoomed in on a hub (a local graph framed at zoom 2, a hub of
    // radius 68), the reach passed half the screen's height, no placement
    // ever covered, and each frame placed again and asked for the next, for
    // as long as the Graph stayed open (E81).
    function cameraRegion(): Region {
      const s = screenBox()
      const reach = reachNow()
      const mx = Math.max((s.x1 - s.x0) / 2, reach.x)
      const my = Math.max((s.y1 - s.y0) / 2, reach.y)
      return labelRegion({ x0: s.x0 - mx, y0: s.y0 - my, x1: s.x1 + mx, y1: s.y1 + my })
    }
    const wantsPlacing = () => camera.k * LABEL_LOOKAHEAD >= scene.fadeZoom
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
        if (region.targets[at] !== 0 && known[i] !== 0) scene.labelZoom[i] = zooms[at]!
      })
      placedBox = region.box
      requestFrame()
    }
    // The labels a placement needs read, and the placement again once
    // they're in. A slot the main process holds no node at is the copy
    // behind; its next part forgets it.
    function readNeeds(region: Region, needs: ArrayLike<number>, asked: number) {
      const slots: number[] = []
      for (let k = 0; k < needs.length; k++) {
        const slot = shape.slots[region.nodes[needs[k]!]!]!
        if (!names.isMissing(slot)) slots.push(slot)
      }
      if (slots.length === 0) return
      reading++
      names
        .want(slots)
        .then(
          () => {
            reading--
            if (!alive) return
            // Measured as they land, so a label the store lets go later stays placed.
            let any = false
            for (const slot of slots) {
              const i = shape.indexOf[slot]!
              if (known[i] === 0 && measureNode(i)) any = true
            }
            if (any && asked === placement) place('camera')
          },
          () => {
            reading--
          },
        )
    }
    /** A small region's labels to read: every one it holds. */
    function unread(region: Region): number[] {
      const out: number[] = []
      region.read.forEach((r, at) => {
        if (r === 0) out.push(at)
      })
      return out
    }
    // A placement for the camera where it is: at once (`now`, where a
    // gesture asks for labels in its first frame: the graph's open, a
    // switch, a slider), off the window's thread (`away`, while the layout
    // moves and at its end, so the frames go on meanwhile,
    // lib/graph-label-worker.ts), or at once while the region is small
    // (`camera`, a pan or a zoom out past the last region, labels read).
    function place(how: 'now' | 'away' | 'camera') {
      lastPlaced = performance.now()
      const asked = ++placement
      if (!wantsPlacing()) {
        scene.labelZoom.fill(Infinity)
        placedBox = null
        namesZoom = Infinity
        return
      }
      const region = cameraRegion()
      const floor = tuningRef.current.fadeZoom
      const zoom = camera.k * NAMES_AHEAD
      const small = region.sites.length <= SITES_AT_ONCE
      if (how === 'now' || (how === 'camera' && small)) {
        landZooms(region, labelZooms(region.sites, floor, region.targets))
        namesZoom = small ? Infinity : zoom
        readNeeds(region, small ? unread(region) : labelNeeds(region.sites, region.read, floor, region.targets, zoom), asked)
        return
      }
      away++
      void labelPlacementAway(region.sites, floor, region.targets.slice(), region.read.slice(), zoom).then(placed => {
        away--
        if (!alive || asked !== placement) return
        landZooms(region, placed.zooms)
        namesZoom = small ? Infinity : zoom
        readNeeds(region, small ? unread(region) : placed.needs, asked)
      })
    }
    const placeLabels = () => place('now')
    const placeLabelsAway = () => place('away')
    // One node's zoom, from the sites around it, wherever it stands: "Show
    // in graph" zooms in until its label is in, once their labels are read
    // (`applyFocusRef`); an unread one leaves it further in.
    function aroundNode(i: number): Region {
      const x = scene.x[i]!
      const y = scene.y[i]!
      return labelRegion({ x0: x, y0: y, x1: x, y1: y })
    }
    function zoomOfNode(i: number): number {
      const region = aroundNode(i)
      const at = region.nodes.indexOf(i)
      if (at === -1) return Infinity
      return labelZooms(region.sites, tuningRef.current.fadeZoom, region.targets)[at]!
    }
    applySwitchesRef.current = () => {
      const abandoned = abandonLevels()
      applyVisibility()
      layer.visibilityChanged()
      placeLabels()
      // The rest of a first layout in levels, run whole under the new
      // switches: from the seed, a first layout's run, if the order hadn't
      // landed. A flipped switch's reflow, right after, leaves it running;
      // "Show in graph" turning a switch on quietly asks none.
      if (abandoned !== null) {
        const run = abandoned === 'ordering' ? FIRST_RUN : LEVEL_RUN
        planPhases([runMs(shownCount(), run), finishMs(shownCount())], true)
        wholeRun(run, i => saved[i] !== 0)
        rerun = true
        queueMicrotask(() => {
          rerun = false
        })
      }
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
      // The layout's jobs this frame (lib/graph-layout.ts), and the last
      // tick of a neighbourhood's settle.
      let laying = false
      if (moving === 'whole' && !layout.held) laying = layout.frame(now)
      if (settleTick !== null) applySettleTick()
      if (ticked) {
        ticked = false
        // A run on the GPU draws its places itself; else the drawing takes
        // the scene's.
        if (!layout.drawsPlaces) layer.placesChanged()
        // The first paint places the labels. While the layout runs they
        // follow a few times a second, and the layout's end places them
        // for good, off the window's thread: right after Reset layout, at
        // 2,500 nodes, each placement held the window a third of a second
        // and the dots moved in jumps (your report, 2026-11-09). With the
        // camera at or below the floor no label shows (`labelOpacity`), nor
        // with every label shown, so a run there places none until its end.
        // A drag moves one node, and its release places them again.
        if (lastPlaced === 0) placeLabels()
        else if (dragging === -1 && camera.k > scene.fadeZoom && away === 0 && now - lastPlaced > 400) {
          placeLabelsAway()
        }
        if (follow !== -1) centerOn(follow)
      }
      if (lastPlaced !== 0 && away === 0 && wantsPlacing()) {
        if (!covered()) place('camera')
        // Zoomed in past what the last reads cover: more labels can show.
        else if (reading === 0 && camera.k * NAMES_AGAIN > namesZoom) place('camera')
      }
      if (framing) frameStep()
      const fading = advanceFades(now)
      const view = fitCanvas()
      // The far view's links catching up ask for the next frame too.
      const catchingUp = layer.draw(camera, view, paints, now)
      paintOverlay(ctx, scene, camera, view, { paints, channels })
      auditFrame()
      // A frame the layout painted moves the badge: none is asked for it alone.
      if (layoutBegan !== 0 || shownPercent !== null) showProgress(now)
      if (fading || catchingUp || laying || framing) requestFrame()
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

    // The bounding box of the nodes `of` names, every node's by default.
    function boundsOf(of?: Iterable<number>) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      const take = (i: number) => {
        const x = scene.x[i]!, y = scene.y[i]!
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      if (of === undefined) for (let i = 0; i < n; i++) take(i)
      else for (const i of of) take(i)
      return { minX, minY, maxX, maxY }
    }

    // The zoom's floor: GRAPH_ZOOM_MIN, or below it while the whole graph
    // needs more room to fit (EA14c, part 6: the far view at every size).
    // Set from the places at the open and each time the layout settles.
    let zoomFloor = GRAPH_ZOOM_MIN
    function fitScale(of?: Iterable<number>): number {
      const { minX, minY, maxX, maxY } = boundsOf(of)
      if (!isFinite(minX)) return Infinity
      const { w, h } = viewSize()
      const insets = getViewportInsets()
      const padding = 80
      const availW = Math.max(1, w - insets.left - insets.right)
      const availH = Math.max(1, h - insets.top - insets.bottom)
      return Math.min((availW - padding * 2) / Math.max(1, maxX - minX), (availH - padding * 2) / Math.max(1, maxY - minY))
    }
    function settleZoomFloor() {
      zoomFloor = Math.min(GRAPH_ZOOM_MIN, fitScale() * 0.8)
      zoomBehavior.scaleExtent([zoomFloor, GRAPH_ZOOM_MAX])
    }

    const zoomBehavior: ZoomBehavior<HTMLCanvasElement, unknown> = d3Zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([zoomFloor, GRAPH_ZOOM_MAX])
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
        if (event.sourceEvent) {
          follow = -1
          framing = false
        }
        const t = event.transform
        camera = { k: t.k, x: t.x, y: t.y }
        zoomScale = t.k
        // Persist the camera so re-mounting the section restores pan/zoom.
        // Captures programmatic transforms too (fit-to-viewport, focus,
        // search) — they all flow through this handler via zoom.transform.
        // A local graph keeps a camera of its own: the map's waits for its return.
        if (localView !== null) persistedGraphState.localCamera = { k: t.k, x: t.x, y: t.y }
        else persistedGraphState.camera = { k: t.k, x: t.x, y: t.y }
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
      if (selected !== -1) {
        selected = -1
        applyHover(-1)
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
      // A local graph frames itself, its card open to set the depth: its
      // fits clear the card too (EA14e).
      let right = 0
      const card = localView !== null ? container.querySelector<HTMLElement>('.graph-controls--open') : null
      if (card) right = Math.max(0, container.getBoundingClientRect().right - card.getBoundingClientRect().left + 12)
      return { left, top: chromeInset(), right, bottom: 24 }
    }
    function computeFitTransformFor(of?: Iterable<number>, kMax = 2) {
      const { minX, minY, maxX, maxY } = boundsOf(of)
      if (!isFinite(minX)) return zoomIdentity
      const { w, h } = viewSize()
      const insets = getViewportInsets()
      const k = Math.min(kMax, Math.max(zoomFloor, fitScale(of)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      // Centre on the available rect's midpoint, not the canvas's midpoint.
      const availCx = (insets.left + w - insets.right) / 2
      const availCy = (insets.top + h - insets.bottom) / 2
      const tx = availCx - k * cx
      const ty = availCy - k * cy
      return zoomIdentity.translate(tx, ty).scale(k)
    }
    // Restore the persisted camera if we have one — that's the core of
    // pan/zoom persistence across visits. Otherwise fall back to fitting
    // all nodes to the viewport. The persisted transform was captured
    // under whatever sidebar state the user left, so we apply it as-is.
    settleZoomFloor()
    const keptCamera = localView !== null
      ? (persistedGraphState.localCamera ?? persistedGraphState.camera)
      : persistedGraphState.camera
    const initialTransform = keptCamera
      ? zoomIdentity.translate(keptCamera.x, keptCamera.y).scale(keptCamera.k)
      : computeFitTransformFor()
    canvasSel.call(zoomBehavior.transform, initialTransform)

    // Expose an imperative refit so the panel's "Zoom to fit" can re-run the
    // bbox computation against current node positions.
    fitToViewportRef.current = () => {
      framing = false
      canvasSel.call(zoomBehavior.transform, computeFitTransformFor())
    }

    // "Show in graph": the node in the middle of the view, zoomed in until
    // its label is fully in (or closer, if the view already is), selected
    // as a click selects it, so its connections light up; and its focus
    // ring for a few seconds. We tolerate the focus id not matching any
    // visible node — it just means the block isn't currently in the graph.
    let focusClearTimer: number | null = null
    // The node "Show in graph" keeps in the middle while the layout settles
    // (`centerOn`); a pan or a zoom of the user's lets go of it.
    let follow = -1
    function centerOn(i: number) {
      // Where the label is fully in: its own room, or the floor where it
      // has none.
      const own = zoomOfNode(i)
      const floor = tuningRef.current.fadeZoom
      const kLabel = labelFullZoom(Number.isFinite(own) ? own : floor, floor)
      const k = Math.min(GRAPH_ZOOM_MAX, Math.max(zoomFloor, zoomScale, kLabel))
      const { w, h } = viewSize()
      const insets = getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const t = zoomIdentity.translate(cx - k * scene.x[i]!, cy - k * scene.y[i]!).scale(k)
      canvasSel.call(zoomBehavior.transform, t)
    }
    function clearFocusHighlight() {
      if (focusClearTimer != null) {
        clearTimeout(focusClearTimer)
        focusClearTimer = null
      }
      scene.focusedNode = localView?.focus ?? -1
      requestFrame()
    }
    applyFocusRef.current = (i) => {
      clearFocusHighlight()
      if (i < 0 || i >= n) return
      // The node's label and those around it read first, so the zoom its
      // label needs is its own.
      const around = aroundNode(i).nodes.map(j => shape.slots[j]!)
      void names.want(around).then(() => {
        if (!alive) return
        centerOn(i)
        // The layout may still be moving the node: the camera follows it
        // until the layout ends, or until a pan or a zoom of the user's.
        follow = moving !== null ? i : -1
      })
      clearPendingClick()
      selected = i
      applyHover(i)
      scene.focusedNode = i
      focusClearTimer = window.setTimeout(clearFocusHighlight, 4000)
      requestFrame()
    }

    // The local graph left (EA14e): the map as you left it, its last focus
    // selected with its links lit, and centred where the camera doesn't show it.
    const returnSlot = localView === null ? returnToRef.current : null
    returnToRef.current = null
    if (returnSlot !== null) {
      const i = returnSlot < shape.indexOf.length ? shape.indexOf[returnSlot]! : -1
      if (i >= 0 && scene.hidden[i] === 0) {
        selected = i
        applyHover(i)
        const { w, h } = viewSize()
        const insets = getViewportInsets()
        const sx = scene.x[i]! * camera.k + camera.x
        const sy = scene.y[i]! * camera.k + camera.y
        if (sx < insets.left || sx > w - insets.right || sy < insets.top || sy > h - insets.bottom) {
          void names.want(aroundNode(i).nodes.map(j => shape.slots[j]!)).then(() => {
            if (alive) centerOn(i)
          })
        }
      }
    }

    // The camera frames a local graph as it settles (EA14e): a step a frame
    // toward the fit of its nodes, eased, until the layout rests and the
    // camera with it. A pan or a zoom of yours lets go; under reduced motion
    // it jumps.
    function frameStep() {
      const target = computeFitTransformFor(undefined, 2)
      const ease = reducedMotion() ? 1 : 0.16
      const { w, h } = viewSize()
      const insets = getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const from = camera
      const k = Math.exp(Math.log(from.k) + (Math.log(target.k) - Math.log(from.k)) * ease)
      // The world point in the middle of the view, eased toward the target's.
      const wx = (cx - from.x) / from.k
      const wy = (cy - from.y) / from.k
      const tx = (cx - target.x) / target.k
      const ty = (cy - target.y) / target.k
      const x = wx + (tx - wx) * ease
      const y = wy + (ty - wy) * ease
      canvasSel.call(zoomBehavior.transform, zoomIdentity.translate(cx - k * x, cy - k * y).scale(k))
      const there = Math.abs(Math.log(target.k / from.k)) < 0.002 && Math.hypot(tx - wx, ty - wy) * from.k < 0.5
      if (there && moving === null) framing = false
    }

    // In-graph search: highlight matches, dim everything else, frame the
    // viewport around the match bbox. Empty match set clears the highlight
    // and leaves the camera where it is.
    // Where the camera stood before a search moved it: a search whose
    // matches the switches all hide finds nothing on screen, and the view
    // goes back there; the camera the earlier letters framed showed nodes
    // with nothing of what was typed (your Inbox, 2026-11-15). A search
    // cleared leaves the camera on what it found.
    let searchFrom: ReturnType<typeof zoomTransform> | null = null
    applySearchRef.current = (matches, searching) => {
      if (matches.size === 0) {
        scene.matches = null
        if (searching && searchFrom !== null) canvasSel.call(zoomBehavior.transform, searchFrom)
        searchFrom = null
        requestFrame()
        return
      }
      // Clear the focus highlight if both are active — search wins.
      clearFocusHighlight()
      const matched = new Set([...matches].filter(i => i < n))
      scene.matches = matched
      // A match whose level hasn't come stands nowhere yet.
      const framed = new Set([...matched].filter(i => scene.hidden[i] === 0))
      if (framed.size > 0) {
        framing = false
        if (searchFrom === null) searchFrom = zoomTransform(canvas)
        canvasSel.call(zoomBehavior.transform, computeFitTransformFor(framed, 2.5))
      }
      requestFrame()
    }

    // The layout (EA14d): cosmos.gl on the GPU for what moves the whole
    // graph, today's d3-force on a thread of its own for a neighbourhood
    // (module comment at LOCAL_MOST). No centring by default: it pulls every
    // free node toward the centroid, which feels like an invisible spring
    // back when you drag a hub; the Centre force slider adds it by choice.
    // Collision keeps the discs apart and nothing more: labels make their own
    // room by zoom (lib/graph-labels.ts), and when the layout reserved it
    // instead, every node sat a label's width from every other and the
    // clusters died into a uniform cloud (TASKS.md, 2026-10-01). A hidden
    // node is out of the layout: it holds its spot and pushes nothing. Tags
    // are a clustering agent, so the layout with them is a different layout
    // from the one without (TASKS.md, 2026-10-01).
    const layout = new GpuLayout(glCanvas.getContext('webgl2')!, layer, scene)
    // What moves the places: a run of the whole graph's, a neighbourhood's
    // settle, or nothing.
    let moving: 'whole' | 'local' | null = null
    // The movement under way began with a run of the whole graph's: its end
    // saves what moved as the layout (part 5), its finish and a drag in it too.
    let wholeMovement = false
    // A drop's settle under way: the nodes a person placed, the node dragged
    // and those under the drop (E84). Its end saves them as their own places.
    let placedByHand: Set<number> | null = null
    // The places when the movement began: its end saves what moved off them.
    let restAt: { x: Float64Array; y: Float64Array } | null = null
    // A neighbourhood's settle: what ends it, the nodes it holds by scene
    // index, which of them it moves, and its last tick still to land.
    let stopSettle: (() => void) | null = null
    let settleHeld: Int32Array | null = null
    let settleFree: Uint8Array | null = null
    let settleTick: SettleTick | null = null
    // A local graph keeps its labels' room as it settles (`LABEL_ROOM`), up
    // to `ROOM_MOST` nodes: each node with its label as one box, as it
    // stands on screen at zoom 1. Past that, labels by zoom, as on the map.
    const roomy = localView !== null && n <= ROOM_MOST
    function boxesOf(nodes: ArrayLike<number>): LabelBoxes {
      const px = labelScreenPx(1)
      const disc = nodeScreenScale(1) * tuningRef.current.nodeSize
      const count = nodes.length
      const boxes: LabelBoxes = { half: new Float64Array(count), above: new Float64Array(count), below: new Float64Array(count) }
      for (let k = 0; k < count; k++) {
        const i = nodes[k]!
        const r = scene.r[i]! * disc
        const label = known[i] !== 0
        const width = label ? (scene.width[i]! * px) / LABEL_REF_PX : 0
        const lines = label ? scene.lines[i]!.length : 0
        boxes.half[k] = LABEL_ROOM * (Math.max(r, width / 2) + 2)
        boxes.above[k] = LABEL_ROOM * (r + 1)
        boxes.below[k] = LABEL_ROOM * (r + (lines > 0 ? (LABEL_GAP_EM + lines * LABEL_LINE_EM) * px : 0) + 1)
      }
      return boxes
    }

    // Which nodes have a saved place.
    const saved = seeded.placed.slice()
    let savedCount = 0
    for (let i = 0; i < n; i++) savedCount += saved[i]!
    if (localView === null) mapSceneRef.current = { shape, x: scene.x, y: scene.y, saved }

    function beginMoving() {
      if (restAt === null) restAt = { x: scene.x.slice(), y: scene.y.slice() }
    }

    // The badge's progress: a whole layout's phases, each its time expected
    // (`runMs`, `finishMs`), the one under way, and when the layout began.
    // A drag's settle is no whole layout, and names none.
    let phases: number[] = []
    let phase = 0
    let layoutBegan = 0
    let named = false
    let finishProgress = 0
    let shownPercent: number | null = null
    /** A whole layout's phases; `first` for a first layout, which the badge names whatever its length. */
    function planPhases(next: number[], first = false) {
      phases = next
      phase = 0
      finishProgress = 0
      named = first || next.reduce((a, b) => a + b, 0) >= NAMED_FROM_MS
      if (layoutBegan === 0) layoutBegan = performance.now()
    }
    function wholeProgress(): number {
      let total = 0
      for (const ms of phases) total += ms
      if (total <= 0) return 0
      let done = 0
      for (let k = 0; k < phase && k < phases.length; k++) done += phases[k]!
      const under = phase < phases.length ? phases[phase]! : 0
      const share = moving === 'whole' ? layout.progress : moving === 'local' ? finishProgress : 0
      return Math.min(1, (done + under * share) / total)
    }
    /** The badge's percent, past `LAYING_OUT_AFTER_MS`; React hears a change of a whole percent at most. */
    function showProgress(now: number) {
      const percent = named && layoutBegan !== 0 && now - layoutBegan >= LAYING_OUT_AFTER_MS ? Math.floor(wholeProgress() * 100) : null
      if (percent === shownPercent) return
      shownPercent = percent
      setLayingOut(percent)
    }
    function layoutEnded() {
      phases = []
      layoutBegan = 0
      named = false
      showProgress(0)
    }
    // The movement ended: what moved off its start is saved, and a node
    // placed for the first time; the labels and the zoom's floor follow.
    // A drop's settle saves what a person placed as own places and its other
    // nodes as layout (E84); any other settle saves each as its own.
    function endMoving() {
      moving = null
      layoutEnded()
      const moved: number[] = []
      for (let i = 0; i < n; i++) {
        const x = scene.x[i]!
        const y = scene.y[i]!
        if ((restAt !== null && Math.hypot(x - restAt.x[i]!, y - restAt.y[i]!) > 0.5) || saved[i] === 0) {
          moved.push(i)
          if (saved[i] === 0) savedCount++
          saved[i] = 1
        }
      }
      restAt = null
      ticked = true
      settleZoomFloor()
      // The labels have their places: the followed node gets its last
      // centring at the zoom its label needs, so it waits for them.
      if (follow !== -1) {
        placeLabels()
        centerOn(follow)
        follow = -1
      } else {
        placeLabelsAway()
      }
      savePlaces(moved, wholeMovement, placedByHand ?? undefined)
      placedByHand = null
      wholeMovement = false
      requestFrame()
    }

    // The whole graph's layout, on the GPU: every shown node, those `keep`
    // names held where they stand.
    function wholeRun(run: { alpha: number; decay: number }, keep: (i: number) => boolean) {
      stopLocal()
      beginMoving()
      wholeMovement = true
      // In typed arrays: 20 to 33 ms at a million nodes. Arrays of numbers
      // took 96 to 139 ms (EA14d, part 4b).
      let count = 0
      for (let i = 0; i < n; i++) if (scene.hidden[i] === 0) count++
      const nodes = new Int32Array(count)
      const at = new Int32Array(n).fill(-1)
      for (let i = 0, k = 0; i < n; i++) {
        if (scene.hidden[i] !== 0) continue
        nodes[k] = i
        at[i] = k++
      }
      const links = new Float32Array(2 * m)
      let linked = 0
      for (let e = 0; e < m; e++) {
        const a = at[scene.source[e]!]!
        const b = at[scene.target[e]!]!
        if (a < 0 || b < 0 || a === b) continue
        links[2 * linked] = a
        links[2 * linked + 1] = b
        linked++
      }
      const nodeSize = tuningRef.current.nodeSize
      const pinned = new Uint8Array(count)
      const radii = new Float32Array(count)
      for (let k = 0; k < count; k++) {
        const i = nodes[k]!
        pinned[k] = keep(i) ? 1 : 0
        radii[k] = scene.r[i]! * nodeSize
      }
      layout.start({
        nodes,
        links: links.subarray(0, 2 * linked),
        pinned,
        radii,
        alpha: run.alpha,
        forces: cosmosForces(tuningRef.current, run.decay),
      })
      moving = 'whole'
      requestFrame()
    }
    layout.onPlaces = () => {
      placesMoved()
      ticked = true
      // Held for a drag: the drawing takes the scene's places from here.
      if (layout.held) layer.placesChanged()
      requestFrame()
    }
    layout.onEnd = () => {
      if (moving !== 'whole') return
      if (levels !== null && level < levels.ends.length - 1) nextLevel()
      else {
        levels = null
        waitingFor = null
        phase = Math.max(0, phases.length - 1)
        finishWhole()
      }
    }

    // The first layout in levels (EA14d, part 4; lib/graph-levels.ts): the
    // order worked out on a thread of its own, every node waiting meanwhile;
    // then each level's new nodes placed beside what's placed, and a run of
    // every node shown so far. The last level's end takes the finish.
    let levels: LayoutLevels | null = null
    let level = -1
    let dropOrder: (() => void) | null = null
    // The rest of a first layout in levels began this task: the switch's reflow leaves it.
    let rerun = false
    function firstInLevels() {
      beginMoving()
      wholeMovement = true
      moving = 'whole'
      const shown = new Uint8Array(n)
      const waits = new Uint8Array(n)
      for (let i = 0; i < n; i++) {
        if (scene.hidden[i] !== 0) continue
        shown[i] = 1
        waits[i] = 1
      }
      waitingFor = waits
      applyVisibility()
      layer.visibilityChanged()
      planPhases([], true)
      dropOrder = levelsAway(shown, shape.firstNeighbour, shape.neighbours, plan => {
        dropOrder = null
        if (!alive) return
        levels = plan
        level = -1
        const plans: number[] = []
        plan.ends.forEach((end, k) => plans.push(runMs(end, k === 0 ? FIRST_RUN : LEVEL_RUN)))
        plans.push(finishMs(plan.order.length))
        planPhases(plans, true)
        nextLevel()
      })
      requestFrame()
    }
    function nextLevel() {
      const plan = levels!
      level++
      phase = level
      const from = level === 0 ? 0 : plan.ends[level - 1]!
      const to = plan.ends[level]!
      placeLevel(plan, from, to, shape.firstNeighbour, shape.neighbours, scene.x, scene.y, tuningRef.current.linkDistance / 2, i => slotHash(shape.slots[i]!))
      const waits = waitingFor!
      for (let k = from; k < to; k++) waits[plan.order[k]!] = 0
      applyVisibility()
      layer.visibilityChanged()
      layer.placesChanged()
      placesMoved()
      wholeRun(level === 0 ? FIRST_RUN : LEVEL_RUN, i => saved[i] !== 0)
    }
    /**
     * A switch changed under a first layout in levels: what the levels hadn't
     * reached starts beside what's placed, for every shown node to run
     * (`applySwitchesRef`). Says what it ended: the order still being worked
     * out, or the levels; null for neither.
     */
    function abandonLevels(): 'ordering' | 'levels' | null {
      if (dropOrder === null && levels === null) return null
      const was = levels === null ? 'ordering' : 'levels'
      dropOrder?.()
      dropOrder = null
      if (levels !== null) {
        const from = levels.ends[Math.max(0, level)]!
        placeLevel(levels, from, levels.order.length, shape.firstNeighbour, shape.neighbours, scene.x, scene.y, tuningRef.current.linkDistance / 2, i => slotHash(shape.slots[i]!))
        layer.placesChanged()
      }
      levels = null
      waitingFor = null
      return was
    }
    // The finish (`FINISH`): every shown node, today's forces, or past
    // `fullMost` the collision alone.
    function finishWhole() {
      const nodes: number[] = []
      for (let i = 0; i < n; i++) if (scene.hidden[i] === 0) nodes.push(i)
      const count = nodes.length
      if (count <= FINISH.fullMost) {
        moving = null
        localRun(new Map(nodes.map(i => [i, 0])), FINISH.alpha, true)
        return
      }
      const t = tuningRef.current
      const x = Float64Array.from(nodes, i => scene.x[i]!)
      const y = Float64Array.from(nodes, i => scene.y[i]!)
      settleHeld = Int32Array.from(nodes)
      settleFree = new Uint8Array(count).fill(1)
      moving = 'local'
      stopSettle = settleAway(
        {
          x,
          y,
          r: Float64Array.from(nodes, i => scene.r[i]! * t.nodeSize),
          free: settleFree,
          anchorX: x,
          anchorY: y,
          anchorK: new Float64Array(count),
          links: new Int32Array(0),
          degree: new Int32Array(count),
          forces: { ...settleForces(t), collidePad: FINISH.pad },
          alpha: 1,
          collideOnly: FINISH.ticks,
        },
        tick => {
          settleTick = tick
          requestFrame()
        },
      )
    }
    // A drag takes hold: a run of the whole graph's stops where it stands,
    // its places read back; a neighbourhood's settle stops where its last
    // tick put the nodes.
    function holdLayout() {
      if (moving === 'whole') layout.hold()
      else if (moving === 'local') stopLocal()
    }

    function stopLocal() {
      stopSettle?.()
      stopSettle = null
      settleHeld = null
      settleFree = null
      settleTick = null
      if (moving === 'local') moving = null
    }
    // A neighbourhood's settle (lib/graph-settle.ts): the `freed` nodes,
    // each drawn back to where it stands by its weight, among the shown
    // nodes within the repulsion's reach and their neighbours, held.
    function localRun(freed: Map<number, number>, alpha: number, fast = false) {
      if (moving === 'whole') return
      stopLocal()
      if (freed.size === 0) {
        if (restAt !== null) endMoving()
        return
      }
      beginMoving()
      const t = tuningRef.current
      const forces = settleForces(t)
      const free = [...freed.keys()]
      const linked = new Set<number>()
      for (const i of free) eachNeighbour(i, j => linked.add(j))
      const nodes = settleNodes(scene.x, scene.y, scene.hidden, free, forces.distanceMax, linked)
      const at = new Map<number, number>()
      nodes.forEach((i, k) => at.set(i, k))
      // The shown links among them, and each node's shown links in the
      // whole graph, by which d3's link force shares a pull.
      const links: number[] = []
      const degree = new Int32Array(nodes.length)
      for (let e = 0; e < m; e++) {
        const a = scene.source[e]!
        const b = scene.target[e]!
        if (scene.hidden[a] !== 0 || scene.hidden[b] !== 0) continue
        const ka = at.get(a)
        const kb = at.get(b)
        if (ka !== undefined) degree[ka]!++
        if (kb !== undefined) degree[kb]!++
        if (ka !== undefined && kb !== undefined) links.push(ka, kb)
      }
      const isFree = new Uint8Array(nodes.length)
      for (const i of free) isFree[at.get(i)!] = 1
      const x = Float64Array.from(nodes, i => scene.x[i]!)
      const y = Float64Array.from(nodes, i => scene.y[i]!)
      settleHeld = nodes
      settleFree = isFree
      moving = 'local'
      stopSettle = settleAway(
        {
          x,
          y,
          r: Float64Array.from(nodes, i => scene.r[i]! * t.nodeSize),
          free: isFree,
          anchorX: x.slice(),
          anchorY: y.slice(),
          anchorK: Float64Array.from(nodes, i => freed.get(i) ?? 0),
          links: Int32Array.from(links),
          degree,
          forces: roomy ? { ...forces, charge: forces.charge * LOCAL_CHARGE } : forces,
          alpha,
          fast,
          ...(roomy ? { boxes: boxesOf(nodes) } : {}),
        },
        tick => {
          settleTick = tick
          requestFrame()
        },
      )
    }
    function applySettleTick() {
      const tick = settleTick!
      settleTick = null
      finishProgress = tick.progress
      const nodes = settleHeld
      const free = settleFree
      if (nodes === null || free === null) return
      for (let k = 0; k < nodes.length; k++) {
        if (free[k] === 0) continue
        scene.x[nodes[k]!] = tick.x[k]!
        scene.y[nodes[k]!] = tick.y[k]!
      }
      placesMoved()
      layer.placesChanged()
      ticked = true
      if (tick.done) {
        stopSettle = null
        settleHeld = null
        settleFree = null
        endMoving()
      }
    }

    // A local graph opens (EA14e): a new focus lays its neighbourhood out
    // fresh around it, and a depth or a switch re-settles it gently, from
    // where its nodes stand; a write settles only what's new, beside the
    // rest. The focus holds still. Its labels are read first, for the room
    // they take, and the travel starts once the last picture has faded.
    function openLocal(focus: number) {
      const free: number[] = []
      for (let i = 0; i < n; i++) {
        if (i !== focus && (why !== 'keep' || seeded!.placed[i] === 0)) free.push(i)
      }
      if (free.length === 0) return
      const frames = why !== 'keep' || free.length === n - 1
      const reads = roomy ? names.want(shape.slots) : Promise.resolve()
      const wait = Math.max(0, pictureEndsRef.current - performance.now())
      void Promise.all([reads, new Promise(done => window.setTimeout(done, wait))]).then(() => {
        if (!alive) return
        if (roomy) for (let i = 0; i < n; i++) measureNode(i)
        // The camera moves with the travel, once the picture has gone.
        framing = frames
        const run = why === 'reflow' ? REFLOW_RUN : FIRST_RUN
        if (n <= LOCAL_MOST) {
          localRun(new Map(free.map(i => [i, 0])), run.alpha, reducedMotion())
          return
        }
        const freed = new Uint8Array(n)
        for (const i of free) freed[i] = 1
        planPhases([runMs(n, run), finishMs(n)], why === 'fresh')
        wholeRun(run, i => freed[i] === 0)
      })
      requestFrame()
    }

    // An open that finds nodes with no place: a few beside placed ones
    // settle there; many, or a graph with none placed, lay out whole.
    if (localView !== null) openLocal(localView.focus)
    else {
      const unplaced: number[] = []
      for (let i = 0; i < n; i++) {
        if (saved[i] === 0 && scene.hidden[i] === 0) unplaced.push(i)
      }
      if (unplaced.length > 0 && savedCount > 0 && unplaced.length <= LOCAL_MOST) {
        localRun(new Map(unplaced.map(i => [i, 0])), FIRST_RUN.alpha)
      } else if (unplaced.length > LEVELS_FROM && savedCount === 0) {
        firstInLevels()
      } else if (unplaced.length > 0) {
        planPhases([runMs(unplaced.length, FIRST_RUN), finishMs(unplaced.length)], true)
        wholeRun(FIRST_RUN, i => saved[i] !== 0)
      } else if (savedCount < n) {
        // Only hidden nodes are new: they're saved where they were seeded,
        // as a layout's places, which a whole layout's hidden nodes can be.
        beginMoving()
        wholeMovement = true
        endMoving()
      }
    }

    // The tuning sliders, applied to the drawing and the labels.
    function applyTuning() {
      const t = tuningRef.current
      scene.fadeZoom = t.fadeZoom
      scene.nodeSize = t.nodeSize
      scene.linkWidth = t.linkWidth
      placeLabels()
    }

    // A force slider moves: the layout re-settles under it in real time,
    // staying warm while the slider keeps moving, and cooling shortly after
    // the last change; its end saves what it found. A run under way takes
    // the new forces.
    let tuneTimer = 0
    function tuneLive() {
      // A local graph re-settles under the slider on its own thread, the focus held.
      if (roomy) {
        const free: number[] = []
        for (let i = 0; i < n; i++) if (i !== localView!.focus) free.push(i)
        localRun(new Map(free.map(i => [i, 0])), TUNE_RUN.alpha)
        return
      }
      if (moving === 'whole' && !layout.held) layout.setForces(cosmosForces(tuningRef.current, TUNE_RUN.decay))
      else {
        planPhases([runMs(shownCount(), TUNE_RUN), finishMs(shownCount())])
        wholeRun(TUNE_RUN, i => i === dragging)
      }
      layout.warm(0.3)
      if (tuneTimer !== 0) window.clearTimeout(tuneTimer)
      tuneTimer = window.setTimeout(() => {
        tuneTimer = 0
        layout.warm(0)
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
      if (rerun) return
      planPhases([runMs(shownCount(), REFLOW_RUN), finishMs(shownCount())])
      wholeRun(REFLOW_RUN, i => i === dragging)
    }
    function shownCount(): number {
      let count = 0
      for (let i = 0; i < n; i++) if (scene.hidden[i] === 0) count++
      return count
    }
    reflowRef.current = reflow

    // Hidden, the Graph rests (E3, docs/efficiency-audit.md): no frame is
    // painted, so a run of the whole graph's takes no steps, and a
    // neighbourhood's last tick waits. It ran on after the view hid, at
    // 100,000 blocks for minutes. Shown again, the layout goes on from
    // there, and a frame paints what changed meanwhile.
    let resting = false
    function rest(hidden: boolean) {
      resting = hidden
      if (hidden) {
        // A run of the whole graph's holds, its places read into the scene.
        if (moving === 'whole') layout.hold()
        if (frame !== 0) {
          cancelAnimationFrame(frame)
          frame = 0
        }
        return
      }
      if (moving === 'whole' && dragging === -1) layout.release()
      // A colour that changed while hidden: resolved before the first frame.
      if (paintsStale) repaint()
      requestFrame()
    }
    restRef.current = rest

    // The scene as drawn, for probes and specs. Its ids and labels are every
    // node's, read for it apart from the placement's (`probeNames`):
    // `__graph()` reads them first and answers a promise; `__graphNow()`
    // answers at once with what the last read found, for a probe sampling
    // every frame.
    function nameOf(i: number): { id: string; label: string } | null {
      const slot = shape.slots[i]!
      const probed = probeNames.get(slot)
      if (probed !== undefined) return probed
      const id = names.id(slot)
      return id === undefined ? null : { id, label: names.label(slot) ?? '' }
    }
    function snapshotNow(): GraphSnapshot {
      const { k, x: tx, y: ty } = camera
      const ms = screenMeasures(k, scene.nodeSize)
      return {
        camera: { ...camera },
        settling: !resting && moving !== null,
        dim: scene.dim,
        hovered: hoveredIndex === -1 ? null : (nameOf(hoveredIndex)?.id ?? null),
        searching: scene.matches !== null,
        lod: layer.levelOfDetail(),
        nodes: Array.from({ length: n }, (_, i) => {
          const sx = scene.x[i]! * k + tx
          const sy = scene.y[i]! * k + ty
          const sr = scene.r[i]! * ms.s
          const raised = scene.raisedNodes.get(i)
          const name = nameOf(i)
          // A label the placement hasn't read, wrapped for the probe alone.
          let lines = scene.lines[i]!
          let width = scene.width[i]!
          if (known[i] === 0) {
            const measure = measureOf(i)
            lines = wrapLabel(name?.label ?? '', measure)
            if (scene.more[i]! > 0) lines.push(`+${scene.more[i]}`)
            width = Math.max(...lines.map(measure))
          }
          const w = width * ms.labelScale
          return {
            id: name?.id ?? '',
            kind: isTag(i) ? ('tag' as const) : ('block' as const),
            tag: tagName(shape, i),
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
            fill: scene.palette[scene.fill[i]!]!,
            fillHi: scene.palette[scene.fillHi[i]!]!,
            label: {
              lines,
              opacity: labelOpacity(k, scene.labelZoom[i]!, scene.fadeZoom),
              px: ms.px,
              left: sx - w / 2,
              top: sy + sr + LABEL_GAP_EM * ms.px,
              width: w,
              height: lines.length * LABEL_LINE_EM * ms.px,
            },
          }
        }),
        edges: Array.from({ length: m }, (_, e) => ({
          source: nameOf(scene.source[e]!)?.id ?? '',
          target: nameOf(scene.target[e]!)?.id ?? '',
          kind: scene.dashed[e] !== 0 ? ('supertag' as const) : ('link' as const),
          hidden: scene.edgeHidden[e] !== 0,
          lit: scene.raisedEdges.get(e)?.lit ?? false,
          stroke: paintOf(scene, scene.stroke[e]!),
          stops: scene.stroke[e] === NO_PAINT ? [scene.palette[scene.stopA[e]!]!, scene.palette[scene.stopB[e]!]!] as [string, string] : null,
        })),
      }
    }
    async function snapshot(): Promise<GraphSnapshot> {
      const wanted: number[] = []
      for (let i = 0; i < n; i++) {
        const slot = shape.slots[i]!
        if (!probeNames.has(slot) || probeStale.has(slot)) wanted.push(slot)
      }
      for (const slot of wanted) probeStale.delete(slot)
      for (let at = 0; at < wanted.length; at += 5_000) {
        const answer = await localDataService.graphNames(wanted.slice(at, at + 5_000))
        answer.slots.forEach((slot, j) => {
          const id = answer.ids[j] ?? null
          if (id !== null) probeNames.set(slot, { id, label: answer.labels[j] ?? '' })
        })
      }
      return snapshotNow()
    }
    // The picture this scene leaves as the next is built (EA14e): drawn now,
    // laid over the next scene and faded out, so what leaves fades rather
    // than vanishing, the nodes that stay drawn in both places at once until
    // the next scene's travel starts. A local graph leaves one at `quick`
    // unless a gesture asked for another; the map, only when one asked.
    function leavePicture() {
      const fade = pictureRef.current ?? (localView !== null ? 'quick' : null)
      pictureRef.current = null
      const picture = pictureCanvasRef.current
      if (fade === null || picture === null || !shownRef.current) return
      const view = fitCanvas()
      // Drawn and copied in one task: the GPU's canvas keeps its picture until the frame is shown.
      layer.draw(camera, view, paints, performance.now())
      paintOverlay(ctx, scene, camera, view, { paints, channels })
      picture.width = canvas.width
      picture.height = canvas.height
      const drawn = picture.getContext('2d')
      if (drawn === null) return
      drawn.clearRect(0, 0, picture.width, picture.height)
      drawn.drawImage(gpuCanvas, 0, 0, picture.width, picture.height)
      drawn.drawImage(canvas, 0, 0)
      const duration = tokenMs(fade === 'quick' ? '--motion-quick' : '--motion-slow')
      pictureEndsRef.current = performance.now() + duration
      for (const running of picture.getAnimations()) running.cancel()
      picture.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration,
        easing: `cubic-bezier(${paints.ease.join(', ')})`,
        fill: 'forwards',
      })
    }

    const probeHost = container as HTMLDivElement & { __graph?: () => Promise<GraphSnapshot>; __graphNow?: () => GraphSnapshot }
    probeHost.__graph = snapshot
    probeHost.__graphNow = snapshotNow
    requestFrame()

    return () => {
      leavePicture()
      // The tooltip described this scene's node.
      setTooltip(null)
      alive = false
      offForget()
      dropOrder?.()
      stopLocal()
      setLayingOut(null)
      layout.dispose()
      fitToViewportRef.current = null
      applyFocusRef.current = null
      selectionRef.current = null
      applySearchRef.current = null
      applySwitchesRef.current = null
      applyTintsRef.current = null
      applyTuningRef.current = null
      reflowRef.current = null
      restRef.current = null
      delete probeHost.__graph
      delete probeHost.__graphNow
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
  }, [graph, seeded, names, openBlock, navigateToTag, showPreview, schedulePreviewHide, moveTooltip, buildTick])

  // A colour picked while the graph is open tints the scene again, the
  // layout untouched. The build effect tints what it makes itself, so a
  // rebuild for any reason paints coloured from its first frame.
  useEffect(() => {
    applyTintsRef.current?.()
  }, [tagColors, graph])

  // "Show in graph" names its node by id, and the window holds the graph by
  // slot (EA14d, part 3): the main process says the node's slot, then the
  // focus applies to the scene the shape built. Applied again whenever the
  // graph changes, to the freshly built scene.
  const [focus, setFocus] = useState<{ shape: GraphShape; i: number } | null>(null)
  // "Show in graph" asks to see one block, so the switch hiding it turns on.
  // Once per focus while mounted: a rebuild re-applies the focus, and a
  // switch turned back off after that stays off.
  const revealedFocusRef = useRef<string | null>(null)
  useEffect(() => {
    if (!focusBlockId || !data) {
      setFocus(null)
      return
    }
    let current = true
    void localDataService.graphSlots([focusBlockId]).then(answer => {
      if (!current) return
      const slot = answer.slots[0] ?? null
      const i = slot === null || slot >= data.indexOf.length ? -1 : data.indexOf[slot]!
      // With the local graph's switch on, "Show in graph" moves its focus
      // to the row's node, once (EA14e); the focus shows whatever the
      // switches say.
      if (localOnRef.current) {
        setFocus(null)
        if (i < 0 || revealedFocusRef.current === focusBlockId) return
        revealedFocusRef.current = focusBlockId
        focusOn({ id: focusBlockId, slot: slot! })
        return
      }
      setFocus({ shape: data, i })
      if (i < 0 || revealedFocusRef.current === focusBlockId) return
      revealedFocusRef.current = focusBlockId
      if (isMuted(data, i)) setShowUntagged(true)
      if (data.kind[i] === GRAPH_NODE_DAY) setShowDays(true)
      if (data.kind[i] === GRAPH_NODE_OPTION) setShowOptions(true)
    })
    return () => {
      current = false
    }
  }, [focusBlockId, data, focusOn])
  useEffect(() => {
    applyFocusRef.current?.(focus !== null && focus.shape === graph ? focus.i : -1)
  }, [focus, graph])

  // Apply / clear search highlight when matches or the graph change.
  useEffect(() => {
    applySearchRef.current?.(searchMatches, searching)
  }, [searchMatches, searching])

  if (error) {
    return (
      <div className="graph-view graph-view--empty">
        <EmptyState className="graph-empty-message">Couldn't load graph: {error}</EmptyState>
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
  const tintOf = (tag: string | null): CSSProperties | undefined => {
    const colour = tag === null ? undefined : tagColors.get(tag)
    return colour ? ({ '--tag-tint': tagTintVar(colour) } as CSSProperties) : undefined
  }
  const tooltipTint = tintOf(tooltip?.tag ?? null)

  if (data && data.slots.length === 0) {
    return (
      <div className="graph-view graph-view--empty">
        <EmptyState className="graph-empty-message">
          No connections yet — tag or link some blocks to see them here.
        </EmptyState>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="graph-view">
      {graph && (
        <div className="graph-stats">
          {graph.slots.length} nodes · {graph.source.length} edges
          {layingOutShown !== null && (
            <span className={`graph-stats-laying-out${layingOutShown.leaving ? ' is-leaving' : ''}`}> · Laying out {layingOutShown.percent}%</span>
          )}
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
              <TextInput
                search
                clearable
                boxClassName="graph-search-box"
                className="graph-search-input"
                placeholder="Find a node…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {searchHidden !== null && (
              <div className="graph-search-hidden">
                {searchHidden.slots.length === 1 ? (
                  <><span className="graph-search-hidden-name">{hiddenLabel ?? 'The match'}</span> is hidden</>
                ) : (
                  `${searchHidden.slots.length} matches are hidden`
                )}
                {`: ${searchHidden.switches.join(' and ')} ${searchHidden.switches.length === 1 ? 'is' : 'are'} off`}
              </div>
            )}
            <label className="graph-control-row">
              <span className="graph-control-label">Local graph</span>
              <Switch checked={localOn} onChange={turnLocal} />
            </label>
            {localOn && (
              <>
                <div className="graph-local-focus">
                  {local !== null && focusLabel !== null ? (
                    <>
                      Around <span className="graph-local-focus-name">{focusLabel}</span>
                    </>
                  ) : (
                    'Click a node to focus on it'
                  )}
                </div>
                <div className="graph-control-row graph-control-row--still">
                  <span className="graph-control-label">Depth</span>
                  <SegmentedControl
                    label="Depth"
                    segments={LOCAL_DEPTHS.map(d => ({ id: String(d), label: String(d) }))}
                    value={String(localDepth)}
                    onChange={id => pickDepth(Number(id) as LocalDepth)}
                  />
                </div>
              </>
            )}
            <label className="graph-control-row">
              <span className="graph-control-label">Show tags</span>
              <Switch checked={showTags} onChange={(on) => {
                switchFlipped()
                setShowTags(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show options</span>
              <Switch checked={showOptions} onChange={(on) => {
                switchFlipped()
                setShowOptions(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show untagged</span>
              <Switch checked={showUntagged} onChange={(on) => {
                switchFlipped()
                setShowUntagged(on)
              }} />
            </label>
            <label className="graph-control-row">
              <span className="graph-control-label">Show days</span>
              <Switch checked={showDays} onChange={(on) => {
                switchFlipped()
                setShowDays(on)
              }} />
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
              <Button
                variant="ghost"
                className="graph-controls-action"
                onClick={handleZoomToFit}
              >
                <Icon name="zoom_fit" size={16} />
                Zoom to fit
              </Button>
              {/* A local graph's places are kept for the session alone: nothing to reset. */}
              {local === null && (
                <Button
                  variant="ghost"
                  className="graph-controls-action graph-controls-action--danger"
                  onClick={() => setAskingReset(true)}
                >
                  <Icon name="arrow_counterclockwise" size={16} />
                  Reset layout
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
      <canvas ref={glCanvasRef} className="graph-gl" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className="graph-canvas"
        role="img"
        aria-label={graph ? `Graph of ${graph.slots.length} nodes and ${graph.source.length} edges` : 'Graph'}
      />
      <canvas ref={pictureCanvasRef} className="graph-picture" aria-hidden="true" />
      {askingReset && (
        <ConfirmDialog
          title="Reset the layout?"
          body={<p>Every node’s place goes, and the graph lays itself out again. Undo can’t bring the places back.</p>}
          confirmLabel="Reset layout"
          destructive
          onConfirm={() => void handleResetLayout()}
          onCancel={() => setAskingReset(false)}
        />
      )}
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
          <div className="graph-tooltip-label" style={tooltip.kind === 'tag' ? tooltipTint : undefined}>
            {tooltip.kind === 'tag' && tooltip.tag ? (
              <>
                <TagIcon className="graph-tooltip-tag-icon" />
                {displayTagName(tooltip.tag)}
              </>
            ) : (
              tooltip.label
            )}
          </div>
          {/* Each tag as its chip draws it in the outline, the outline's gap
              between them (your word of 2026-11-13: the names ran together). */}
          {tooltip.kind === 'block' && tooltip.tags.length > 0 && (
            <div className="graph-tooltip-tags">
              {tooltip.tags.map((tag) => <TagChip key={tag} tag={tag} readOnly />)}
            </div>
          )}
          {tooltip.kind === 'tag' && (
            <div className="graph-tooltip-tag">Tag</div>
          )}
        </div>
      )}
    </div>
  )
}
