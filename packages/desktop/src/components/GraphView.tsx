import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { zoomIdentity, zoomTransform } from 'd3-zoom'
import { useGraphData } from '../hooks/useGraphData.js'
import type { GraphShape } from '../lib/held-graph.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useGraphCalls } from '../hooks/useGraphCalls.js'
import { useGraphFind } from '../hooks/useGraphFind.js'
import { useGraphPointerCards } from '../hooks/useGraphPointerCards.js'
import { useGraphSettings, useGraphSettingsApplied } from '../hooks/useGraphSettings.js'
import { useLocalGraph, useLocalShape } from '../hooks/useLocalGraph.js'
import { useShowInGraph } from '../hooks/useShowInGraph.js'
import { useTagColors } from '../hooks/useTagColors.js'
import {
  GRAPH_ZOOM_MAX,
  LABEL_GAP_EM,
  LABEL_LINE_EM,
  LABEL_REF_PX,
  labelFullZoom,
  labelScreenPx,
  nodeScreenScale,
} from '../lib/graph-labels.js'
import { settleNodes, type LabelBoxes } from '../lib/graph-settle.js'
import { movementSavedAs } from '../lib/graph-saves.js'
import { settleAway } from '../lib/graph-settle-worker.js'
import { placeLevel, type LayoutLevels } from '../lib/graph-levels.js'
import { levelsAway } from '../lib/graph-levels-worker.js'
import type { LocalWhy } from '../lib/graph-local.js'
import { tokenMs } from '../lib/css-tokens.js'
import { cosmosForces, settleForces } from '../lib/graph-tuning.js'
import { seedPlaces, slotHash, type MapScene, type ShownScene } from '../lib/graph-seeds.js'
import {
  FINISH,
  finishMs,
  FIRST_RUN,
  LABEL_ROOM,
  LAYING_OUT_AFTER_MS,
  LEVEL_RUN,
  LEVELS_FROM,
  LOCAL_CHARGE,
  LOCAL_MOST,
  NAMED_FROM_MS,
  REFLOW_RUN,
  runMs,
  TUNE_RUN,
} from '../lib/graph-runs.js'
import { GraphNodePreview } from './GraphNodePreview.js'
import { GraphControls } from './graph-view/GraphControls.js'
import { GraphTooltip } from './graph-view/GraphTooltip.js'
import { createRun, type GraphRun } from './graph-view/run.js'
import { installCamera } from './graph-view/camera.js'
import { installDrag } from './graph-view/drag.js'
import { installFrames } from './graph-view/frames.js'
import { installHover } from './graph-view/hover.js'
import { installLabels } from './graph-view/labels.js'
import { installSnapshot } from './graph-view/snapshot.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import '../styles/graph.css'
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

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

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
  const { tooltip, setTooltip, tooltipElRef, moveTooltip, preview, setPreview, cancelPreviewHide, schedulePreviewHide, showPreview } = useGraphPointerCards()
  // Opening a node from the graph is a jump: the node where it lives, with
  // no path (docs/plans/library-out-of-paths.md, §1). A value with no place
  // of its own opens under the block that holds it.
  const openBlock = useCallback((id: string) => {
    void jumpToBlock(id, 'graph-node')
  }, [jumpToBlock])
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
  const lastSceneRef = useRef<ShownScene | null>(null)
  // Whether the scene showing is a local graph's.
  const sceneLocalRef = useRef(false)
  // The map's last scene: its shape, its places as they stand, and which of
  // them are saved, for the map's return on the same shape.
  const mapSceneRef = useRef<MapScene | null>(null)
  // The selected node's slot in the scene showing, null for none (the build effect's).
  const selectionRef = useRef<(() => number | null) | null>(null)
  // The last focus: selected on the map as the local graph leaves, and centred if off screen.
  const returnToRef = useRef<number | null>(null)
  const settings = useGraphSettings({ sceneLocalRef, localWhyRef, pictureRef })
  const { showTags, showOptions, setShowOptions, showUntagged, setShowUntagged, showDays, setShowDays } = settings
  const { searchQuery, tuningRef, applyTuningRef, reflowRef, visibilityRef, askingReset, setAskingReset, handleResetLayout } = settings
  const localGraph = useLocalGraph({ names, data, sceneLocalRef, localWhyRef, pictureRef, selectionRef, returnToRef })
  const { localOn, localFocus, setLocalFocus, localDepth, localOnRef, focusOn, focusOnSlotRef } = localGraph
  useGraphSettingsApplied({ settings, applySwitchesRef })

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
  const handleZoomToFit = () => {
    fitToViewportRef.current?.()
  }

  const local = useLocalShape({ data, names, localOn, localFocus, setLocalFocus, localDepth, showTags, showOptions, showUntagged, showDays })
  // What the scene is built from: the local graph's shape, or the whole graph's.
  const graph: GraphShape | null = local ?? data

  // Where each node starts (`seedPlaces`, lib/graph-seeds.ts).
  const seeded = useMemo(() => {
    if (!graph) return null
    return seedPlaces(graph, lastSceneRef.current, mapSceneRef.current, tuningRef.current.linkDistance)
  }, [graph, tuningRef])

  const { searching, searchMatches, searchHidden, hiddenLabel } = useGraphFind({ searchQuery, data, graph, names, showTags, showOptions, showUntagged, showDays })
  const { saveInTurns, getBlockTags, graphNames } = useGraphCalls()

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
    // The scene from the shape, and what the concerns share (graph-view/run.ts).
    const made = createRun({
      shape: graph,
      seeded,
      names,
      containerRef,
      canvasRef,
      glCanvasRef,
      pictureCanvasRef,
      shownRef,
      tagColorsRef,
      tuningRef,
      visibilityRef,
      localWhyRef,
      sceneLocalRef,
      lastSceneRef,
      mapSceneRef,
      selectionRef,
      returnToRef,
      pictureRef,
      pictureEndsRef,
      localOnRef,
      focusOnSlotRef,
      fitToViewportRef,
      applyFocusRef,
      applySearchRef,
      applySwitchesRef,
      applyTintsRef,
      applyTuningRef,
      reflowRef,
      restRef,
      openBlock,
      navigateToTag,
      setTooltip,
      moveTooltip,
      showPreview,
      schedulePreviewHide,
      saveInTurns,
      getBlockTags,
      graphNames,
      setLayingOut,
    })
    if (made === null) return
    const run: GraphRun = made
    // The run's constants, once. Its state is read through `run.` at every
    // access, and a section calls another's functions through the run's slots.
    const { canvas, shape, localView, why, n, m, scene, viewSize, eachNeighbour, placesMoved, applyVisibility } = run
    const { layer, known, canvasSel, zoomBehavior, layout, saved, roomy } = run

    // Frames, paints, tints, the WebGL context, the canvas's size and the observers (graph-view/frames.ts).
    const uninstallFrames = installFrames(run)

    // Labels measured, names forgotten, and where each label shows (graph-view/labels.ts).
    const uninstallLabels = installLabels(run)

    // The drag, saving places, and the pointer's point and node (graph-view/drag.ts).
    const uninstallDrag = installDrag(run)

    // Click and double click, hover, the tooltip, the Alt preview and the pointer (graph-view/hover.ts).
    const uninstallHover = installHover(run)

    // Bounds, fit, the zoom's floor, d3-zoom, the wheel, presses on the background, the first fit and Zoom to fit (graph-view/camera.ts).
    const uninstallCamera = installCamera(run)

    // "Show in graph": the node in the middle of the view, zoomed in until
    // its label is fully in (or closer, if the view already is), selected
    // as a click selects it, so its connections light up; and its focus
    // ring for a few seconds. We tolerate the focus id not matching any
    // visible node — it just means the block isn't currently in the graph.
    let focusClearTimer: number | null = null
    // The node in the middle of the view, at the zoom its label needs; the
    // node "Show in graph" follows (`run.follow`) while the layout settles.
    function centerOn(i: number) {
      // Where the label is fully in: its own room, or the floor where it
      // has none.
      const own = run.zoomOfNode(i)
      const floor = tuningRef.current.fadeZoom
      const kLabel = labelFullZoom(Number.isFinite(own) ? own : floor, floor)
      const k = Math.min(GRAPH_ZOOM_MAX, Math.max(run.zoomFloor, run.zoomScale, kLabel))
      const { w, h } = viewSize()
      const insets = run.getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const t = zoomIdentity.translate(cx - k * scene.x[i]!, cy - k * scene.y[i]!).scale(k)
      canvasSel.call(zoomBehavior.transform, t)
    }
    run.centerOn = centerOn
    function clearFocusHighlight() {
      if (focusClearTimer != null) {
        clearTimeout(focusClearTimer)
        focusClearTimer = null
      }
      scene.focusedNode = localView?.focus ?? -1
      run.requestFrame()
    }
    applyFocusRef.current = (i) => {
      clearFocusHighlight()
      if (i < 0 || i >= n) return
      // The node's label and those around it read first, so the zoom its
      // label needs is its own.
      const around = run.aroundNode(i).nodes.map(j => shape.slots[j]!)
      void names.want(around).then(() => {
        if (!run.alive) return
        centerOn(i)
        // The layout may still be moving the node: the camera follows it
        // until the layout ends, or until a pan or a zoom of the user's.
        run.follow = run.moving !== null ? i : -1
      })
      run.clearPendingClick()
      run.selected = i
      run.applyHover(i)
      scene.focusedNode = i
      focusClearTimer = window.setTimeout(clearFocusHighlight, 4000)
      run.requestFrame()
    }

    // The local graph left (EA14e): the map as you left it, its last focus
    // selected with its links lit, and centred where the camera doesn't show it.
    const returnSlot = localView === null ? returnToRef.current : null
    returnToRef.current = null
    if (returnSlot !== null) {
      const i = returnSlot < shape.indexOf.length ? shape.indexOf[returnSlot]! : -1
      if (i >= 0 && scene.hidden[i] === 0) {
        run.selected = i
        run.applyHover(i)
        const { w, h } = viewSize()
        const insets = run.getViewportInsets()
        const sx = scene.x[i]! * run.camera.k + run.camera.x
        const sy = scene.y[i]! * run.camera.k + run.camera.y
        if (sx < insets.left || sx > w - insets.right || sy < insets.top || sy > h - insets.bottom) {
          void names.want(run.aroundNode(i).nodes.map(j => shape.slots[j]!)).then(() => {
            if (run.alive) centerOn(i)
          })
        }
      }
    }

    // The camera frames a local graph as it settles (EA14e): a step a frame
    // toward the fit of its nodes, eased, until the layout rests and the
    // camera with it. A pan or a zoom of yours lets go; under reduced motion
    // it jumps.
    function frameStep() {
      const target = run.computeFitTransformFor(undefined, 2)
      const ease = reducedMotion() ? 1 : 0.16
      const { w, h } = viewSize()
      const insets = run.getViewportInsets()
      const cx = (insets.left + w - insets.right) / 2
      const cy = (insets.top + h - insets.bottom) / 2
      const from = run.camera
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
      if (there && run.moving === null) run.framing = false
    }
    run.frameStep = frameStep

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
        run.requestFrame()
        return
      }
      // Clear the focus highlight if both are active — search wins.
      clearFocusHighlight()
      const matched = new Set([...matches].filter(i => i < n))
      scene.matches = matched
      // A match whose level hasn't come stands nowhere yet.
      const framed = new Set([...matched].filter(i => scene.hidden[i] === 0))
      if (framed.size > 0) {
        run.framing = false
        if (searchFrom === null) searchFrom = zoomTransform(canvas)
        canvasSel.call(zoomBehavior.transform, run.computeFitTransformFor(framed, 2.5))
      }
      run.requestFrame()
    }

    // The layout (EA14d, `layout`, made with the run): cosmos.gl on the GPU for what moves the whole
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
    // from the one without (TASKS.md, 2026-10-01). What moves the places is
    // `run.moving`: a run of the whole graph's, a neighbourhood's settle, or
    // nothing.

    // A local graph keeps its labels' room as it settles (`LABEL_ROOM`), up
    // to `ROOM_MOST` nodes: each node with its label as one box, as it
    // stands on screen at zoom 1. Past that, labels by zoom, as on the map.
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
    run.boxesOf = boxesOf

    if (localView === null) mapSceneRef.current = { shape, x: scene.x, y: scene.y, saved }

    function beginMoving() {
      if (run.restAt === null) run.restAt = { x: scene.x.slice(), y: scene.y.slice() }
    }
    run.beginMoving = beginMoving

    // The badge's progress: a whole layout's phases, each its time expected
    // (`runMs`, `finishMs`), the one under way, and when the layout began.
    // A drag's settle is no whole layout, and names none.
    let phases: number[] = []
    let phase = 0
    let named = false
    /** A whole layout's phases; `first` for a first layout, which the badge names whatever its length. */
    function planPhases(next: number[], first = false) {
      phases = next
      phase = 0
      run.finishProgress = 0
      named = first || next.reduce((a, b) => a + b, 0) >= NAMED_FROM_MS
      if (run.layoutBegan === 0) run.layoutBegan = performance.now()
    }
    run.planPhases = planPhases
    function wholeProgress(): number {
      let total = 0
      for (const ms of phases) total += ms
      if (total <= 0) return 0
      let done = 0
      for (let k = 0; k < phase && k < phases.length; k++) done += phases[k]!
      const under = phase < phases.length ? phases[phase]! : 0
      const share = run.moving === 'whole' ? layout.progress : run.moving === 'local' ? run.finishProgress : 0
      return Math.min(1, (done + under * share) / total)
    }
    /** The badge's percent, past `LAYING_OUT_AFTER_MS`; React hears a change of a whole percent at most. */
    function showProgress(now: number) {
      const percent = named && run.layoutBegan !== 0 && now - run.layoutBegan >= LAYING_OUT_AFTER_MS ? Math.floor(wholeProgress() * 100) : null
      if (percent === run.shownPercent) return
      run.shownPercent = percent
      setLayingOut(percent)
    }
    run.showProgress = showProgress
    function layoutEnded() {
      phases = []
      run.layoutBegan = 0
      named = false
      showProgress(0)
    }
    // The movement ended: what moved off its start is saved, and a node
    // placed for the first time; the labels and the zoom's floor follow.
    // A settle saves what a person placed in it as own places and its other
    // nodes as layout; an open's names no one (E84, `movementSavedAs`).
    function endMoving() {
      run.moving = null
      layoutEnded()
      const moved: number[] = []
      for (let i = 0; i < n; i++) {
        const x = scene.x[i]!
        const y = scene.y[i]!
        if ((run.restAt !== null && Math.hypot(x - run.restAt.x[i]!, y - run.restAt.y[i]!) > 0.5) || saved[i] === 0) {
          moved.push(i)
          if (saved[i] === 0) run.savedCount++
          saved[i] = 1
        }
      }
      run.restAt = null
      run.ticked = true
      run.settleZoomFloor()
      // The labels have their places: the followed node gets its last
      // centring at the zoom its label needs, so it waits for them.
      if (run.follow !== -1) {
        run.placeLabels()
        run.centerOn(run.follow)
        run.follow = -1
      } else {
        run.placeLabelsAway()
      }
      run.savePlaces(moved, movementSavedAs(run.wholeMovement, run.placedByHand))
      run.placedByHand = null
      run.wholeMovement = false
      run.requestFrame()
    }
    run.endMoving = endMoving

    // The whole graph's layout, on the GPU: every shown node, those `keep`
    // names held where they stand.
    function wholeRun(layoutRun: { alpha: number; decay: number }, keep: (i: number) => boolean) {
      run.stopLocal()
      beginMoving()
      run.wholeMovement = true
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
        alpha: layoutRun.alpha,
        forces: cosmosForces(tuningRef.current, layoutRun.decay),
      })
      run.moving = 'whole'
      run.requestFrame()
    }
    run.wholeRun = wholeRun
    layout.onPlaces = () => {
      placesMoved()
      run.ticked = true
      // Held for a drag: the drawing takes the scene's places from here.
      if (layout.held) layer.placesChanged()
      run.requestFrame()
    }
    layout.onEnd = () => {
      if (run.moving !== 'whole') return
      if (levels !== null && level < levels.ends.length - 1) nextLevel()
      else {
        levels = null
        run.waitingFor = null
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
    function firstInLevels() {
      beginMoving()
      run.wholeMovement = true
      run.moving = 'whole'
      const shown = new Uint8Array(n)
      const waits = new Uint8Array(n)
      for (let i = 0; i < n; i++) {
        if (scene.hidden[i] !== 0) continue
        shown[i] = 1
        waits[i] = 1
      }
      run.waitingFor = waits
      applyVisibility()
      layer.visibilityChanged()
      planPhases([], true)
      dropOrder = levelsAway(shown, shape.firstNeighbour, shape.neighbours, plan => {
        dropOrder = null
        if (!run.alive) return
        levels = plan
        level = -1
        const plans: number[] = []
        plan.ends.forEach((end, k) => plans.push(runMs(end, k === 0 ? FIRST_RUN : LEVEL_RUN)))
        plans.push(finishMs(plan.order.length))
        planPhases(plans, true)
        nextLevel()
      })
      run.requestFrame()
    }
    run.firstInLevels = firstInLevels
    function nextLevel() {
      const plan = levels!
      level++
      phase = level
      const from = level === 0 ? 0 : plan.ends[level - 1]!
      const to = plan.ends[level]!
      placeLevel(plan, from, to, shape.firstNeighbour, shape.neighbours, scene.x, scene.y, tuningRef.current.linkDistance / 2, i => slotHash(shape.slots[i]!))
      const waits = run.waitingFor!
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
      run.waitingFor = null
      return was
    }
    run.abandonLevels = abandonLevels
    // The finish (`FINISH`): every shown node, today's forces, or past
    // `fullMost` the collision alone.
    function finishWhole() {
      const nodes: number[] = []
      for (let i = 0; i < n; i++) if (scene.hidden[i] === 0) nodes.push(i)
      const count = nodes.length
      if (count <= FINISH.fullMost) {
        run.moving = null
        run.localRun(new Map(nodes.map(i => [i, 0])), FINISH.alpha, true)
        return
      }
      const t = tuningRef.current
      const x = Float64Array.from(nodes, i => scene.x[i]!)
      const y = Float64Array.from(nodes, i => scene.y[i]!)
      run.settleHeld = Int32Array.from(nodes)
      run.settleFree = new Uint8Array(count).fill(1)
      run.moving = 'local'
      run.stopSettle = settleAway(
        {
          x,
          y,
          r: Float64Array.from(nodes, i => scene.r[i]! * t.nodeSize),
          free: run.settleFree,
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
          run.settleTick = tick
          run.requestFrame()
        },
      )
    }
    // A drag takes hold: a run of the whole graph's stops where it stands,
    // its places read back; a neighbourhood's settle stops where its last
    // tick put the nodes.
    function holdLayout() {
      if (run.moving === 'whole') layout.hold()
      else if (run.moving === 'local') stopLocal()
    }
    run.holdLayout = holdLayout

    function stopLocal() {
      run.stopSettle?.()
      run.stopSettle = null
      run.settleHeld = null
      run.settleFree = null
      run.settleTick = null
      if (run.moving === 'local') run.moving = null
    }
    run.stopLocal = stopLocal
    // A neighbourhood's settle (lib/graph-settle.ts): the `freed` nodes,
    // each drawn back to where it stands by its weight, among the shown
    // nodes within the repulsion's reach and their neighbours, held.
    function localRun(freed: Map<number, number>, alpha: number, fast = false) {
      if (run.moving === 'whole') return
      stopLocal()
      if (freed.size === 0) {
        if (run.restAt !== null) run.endMoving()
        return
      }
      run.beginMoving()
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
      run.settleHeld = nodes
      run.settleFree = isFree
      run.moving = 'local'
      run.stopSettle = settleAway(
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
          ...(roomy ? { boxes: run.boxesOf(nodes) } : {}),
        },
        tick => {
          run.settleTick = tick
          run.requestFrame()
        },
      )
    }
    run.localRun = localRun
    function applySettleTick() {
      const tick = run.settleTick!
      run.settleTick = null
      run.finishProgress = tick.progress
      const nodes = run.settleHeld
      const free = run.settleFree
      if (nodes === null || free === null) return
      for (let k = 0; k < nodes.length; k++) {
        if (free[k] === 0) continue
        scene.x[nodes[k]!] = tick.x[k]!
        scene.y[nodes[k]!] = tick.y[k]!
      }
      placesMoved()
      layer.placesChanged()
      run.ticked = true
      if (tick.done) {
        run.stopSettle = null
        run.settleHeld = null
        run.settleFree = null
        run.endMoving()
      }
    }
    run.applySettleTick = applySettleTick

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
        if (!run.alive) return
        if (roomy) for (let i = 0; i < n; i++) run.measureNode(i)
        // The camera moves with the travel, once the picture has gone.
        run.framing = frames
        const layoutRun = why === 'reflow' ? REFLOW_RUN : FIRST_RUN
        if (n <= LOCAL_MOST) {
          localRun(new Map(free.map(i => [i, 0])), layoutRun.alpha, reducedMotion())
          return
        }
        const freed = new Uint8Array(n)
        for (const i of free) freed[i] = 1
        run.planPhases([runMs(n, layoutRun), finishMs(n)], why === 'fresh')
        run.wholeRun(layoutRun, i => freed[i] === 0)
      })
      run.requestFrame()
    }

    // An open that finds nodes with no place: a few beside placed ones
    // settle there, as layout (E84, `movementSavedAs`); many, or a graph
    // with none placed, lay out whole.
    if (localView !== null) openLocal(localView.focus)
    else {
      const unplaced: number[] = []
      for (let i = 0; i < n; i++) {
        if (saved[i] === 0 && scene.hidden[i] === 0) unplaced.push(i)
      }
      if (unplaced.length > 0 && run.savedCount > 0 && unplaced.length <= LOCAL_MOST) {
        localRun(new Map(unplaced.map(i => [i, 0])), FIRST_RUN.alpha)
      } else if (unplaced.length > LEVELS_FROM && run.savedCount === 0) {
        run.firstInLevels()
      } else if (unplaced.length > 0) {
        run.planPhases([runMs(unplaced.length, FIRST_RUN), finishMs(unplaced.length)], true)
        run.wholeRun(FIRST_RUN, i => saved[i] !== 0)
      } else if (run.savedCount < n) {
        // Only hidden nodes are new: they're saved where they were seeded,
        // as a layout's places, which a whole layout's hidden nodes can be.
        run.beginMoving()
        run.wholeMovement = true
        run.endMoving()
      }
    }

    // The tuning sliders, applied to the drawing and the labels.
    function applyTuning() {
      const t = tuningRef.current
      scene.fadeZoom = t.fadeZoom
      scene.nodeSize = t.nodeSize
      scene.linkWidth = t.linkWidth
      run.placeLabels()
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
      if (run.moving === 'whole' && !layout.held) layout.setForces(cosmosForces(tuningRef.current, TUNE_RUN.decay))
      else {
        run.planPhases([runMs(shownCount(), TUNE_RUN), finishMs(shownCount())])
        run.wholeRun(TUNE_RUN, i => i === run.dragging)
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
      if (run.rerun) return
      run.planPhases([runMs(shownCount(), REFLOW_RUN), finishMs(shownCount())])
      run.wholeRun(REFLOW_RUN, i => i === run.dragging)
    }
    function shownCount(): number {
      let count = 0
      for (let i = 0; i < n; i++) if (scene.hidden[i] === 0) count++
      return count
    }
    run.shownCount = shownCount
    reflowRef.current = reflow

    // Hidden, the Graph rests (E3, docs/efficiency-audit.md): no frame is
    // painted, so a run of the whole graph's takes no steps, and a
    // neighbourhood's last tick waits. It ran on after the view hid, at
    // 100,000 blocks for minutes. Shown again, the layout goes on from
    // there, and a frame paints what changed meanwhile.
    function rest(hidden: boolean) {
      run.resting = hidden
      if (hidden) {
        // A run of the whole graph's holds, its places read into the scene.
        if (run.moving === 'whole') layout.hold()
        if (run.frame !== 0) {
          cancelAnimationFrame(run.frame)
          run.frame = 0
        }
        return
      }
      if (run.moving === 'whole' && run.dragging === -1) layout.release()
      // A colour that changed while hidden: resolved before the first frame.
      if (run.paintsStale) run.repaint()
      run.requestFrame()
    }
    restRef.current = rest

    // The probes' snapshot and the picture this scene leaves (graph-view/snapshot.ts).
    const uninstallSnapshot = installSnapshot(run)
    run.requestFrame()

    return () => {
      uninstallSnapshot()
      run.alive = false
      dropOrder?.()
      stopLocal()
      setLayingOut(null)
      layout.dispose()
      applyFocusRef.current = null
      applySearchRef.current = null
      applyTuningRef.current = null
      reflowRef.current = null
      restRef.current = null
      if (tuneTimer !== 0) window.clearTimeout(tuneTimer)
      if (focusClearTimer != null) clearTimeout(focusClearTimer)
      uninstallCamera()
      uninstallHover()
      uninstallDrag()
      uninstallLabels()
      uninstallFrames()
    }
  }, [graph, seeded, names, openBlock, navigateToTag, showPreview, schedulePreviewHide, moveTooltip, buildTick, setTooltip, tuningRef, visibilityRef, applyTuningRef, reflowRef, localOnRef, focusOnSlotRef, saveInTurns, getBlockTags, graphNames])

  // A colour picked while the graph is open tints the scene again, the
  // layout untouched. The build effect tints what it makes itself, so a
  // rebuild for any reason paints coloured from its first frame.
  useEffect(() => {
    applyTintsRef.current?.()
  }, [tagColors, graph])

  useShowInGraph({ focusBlockId, data, graph, localOnRef, focusOn, setShowUntagged, setShowDays, setShowOptions, applyFocusRef })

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
      <GraphControls
        settings={settings}
        localGraph={localGraph}
        local={local}
        searchHidden={searchHidden}
        hiddenLabel={hiddenLabel}
        handleZoomToFit={handleZoomToFit}
      />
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
      {tooltip && <GraphTooltip tooltip={tooltip} tooltipElRef={tooltipElRef} tagColors={tagColors} />}
    </div>
  )
}
