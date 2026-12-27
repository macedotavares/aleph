import { type D3ZoomEvent, zoomIdentity, zoomTransform } from 'd3-zoom'
import { present } from '@aleph/shared'
import { persistedGraphState } from '../../hooks/useGraphSettings.js'
import { chromeInset } from '../../lib/chrome.js'
import { boundsOf, centredOn, FIT_ZOOM_MOST, fitRoom, fitZoom } from '../../lib/graph-framing.js'
import { GRAPH_ZOOM_MAX, GRAPH_ZOOM_MIN } from '../../lib/graph-labels.js'
import { installFraming } from './framing.js'
import type { GraphRun } from './run.js'

/**
 * The Graph's camera: the nodes' bounds and the fit to the view, the
 * zoom's floor, d3-zoom's pan and zoom, the wheel, a press on the
 * background that clears the selection, the camera kept or fitted at the
 * open, Zoom to fit, and the fit that follows the graph as it moves
 * (`installFraming`). Its cleanup takes the zoom and the camera's listeners
 * off, and Zoom to fit with them.
 */
export function installCamera(run: GraphRun): () => void {
  const { container, canvas, localView, n, scene, viewSize, canvasSel, zoomBehavior } = run
  const { fitToViewportRef } = run

  // The zoom's floor: GRAPH_ZOOM_MIN, or below it while the whole graph
  // needs more room to fit (EA14c, part 6: the far view at every size).
  // Set from the places at the open and each time the layout settles.
  function settleZoomFloor(fit = fitZoom(boundsOf(scene, n), freeRoom())) {
    run.zoomFloor = Math.min(GRAPH_ZOOM_MIN, fit * 0.8)
    zoomBehavior.scaleExtent([run.zoomFloor, GRAPH_ZOOM_MAX])
  }
  run.settleZoomFloor = settleZoomFloor

  zoomBehavior
    .scaleExtent([run.zoomFloor, GRAPH_ZOOM_MAX])
    .filter((event: MouseEvent | TouchEvent | WheelEvent) => {
      // Wheel input is ours (see `onWheel` below): d3's wheel handler zooms
      // on every scroll, which turns a two-finger swipe into a zoom.
      if (event.type === 'wheel') return false
      // The middle button pans from anywhere, a node included: d3-drag
      // takes only the left one.
      if (event.type === 'mousedown' && 'button' in event && event.button === 1) return true
      // Block pan-drags that originate on a node so node-drag wins.
      if (event.type === 'mousedown' || event.type === 'touchstart') {
        const [px, py] = run.pointOf('touches' in event ? present(event.touches[0]) : event)
        if (run.hitAt(px, py) !== -1) return false
      }
      return !event.ctrlKey && !('button' in event && event.button)
    })
    .on('zoom', (event: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
      // A pan or a zoom of the user's ends a "Show in graph" follow.
      if (event.sourceEvent) {
        run.follow = -1
        run.letGoOfView()
      }
      const t = event.transform
      run.camera = { k: t.k, x: t.x, y: t.y }
      run.zoomScale = t.k
      // Persist the camera so re-mounting the section restores pan/zoom.
      // Captures programmatic transforms too (fit-to-viewport, focus,
      // search) — they all flow through this handler via zoom.transform.
      // A local graph keeps a camera of its own: the map's waits for its return.
      if (localView !== null) persistedGraphState.localCamera = { k: t.k, x: t.x, y: t.y }
      else persistedGraphState.camera = { k: t.k, x: t.x, y: t.y }
      run.requestFrame()
    })
  canvasSel.call(zoomBehavior)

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
    const point = run.pointOf(e)
    // d3-zoom hears of these zooms as if Aleph made them: the view is let go of here.
    if (dx !== 0 || dy !== 0) run.letGoOfView()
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
    const [px, py] = run.pointOf(e)
    bgPointerDown = {
      x: e.clientX,
      y: e.clientY,
      onNode: run.hitAt(px, py) !== -1,
    }
  }
  function onBgPointerUp(e: PointerEvent) {
    const start = bgPointerDown
    bgPointerDown = null
    if (!start || start.onNode) return
    if (Math.abs(e.clientX - start.x) > 3 || Math.abs(e.clientY - start.y) > 3) return
    run.clearPendingClick()
    if (run.selected !== -1) {
      run.selected = -1
      run.applyHover(-1)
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
  run.getViewportInsets = getViewportInsets
  const freeRoom = () => fitRoom(viewSize(), getViewportInsets())
  run.freeRoom = freeRoom
  function computeFitTransformFor(of?: Iterable<number>, kMax = FIT_ZOOM_MOST) {
    const box = boundsOf(scene, n, of)
    if (!isFinite(box.minX)) return zoomIdentity
    const room = freeRoom()
    const { k, x, y } = centredOn(box, room, Math.min(kMax, Math.max(run.zoomFloor, fitZoom(box, room))))
    return zoomIdentity.translate(x, y).scale(k)
  }
  run.computeFitTransformFor = computeFitTransformFor
  // Restore the persisted camera if we have one — that's the core of
  // pan/zoom persistence across visits. Otherwise fall back to fitting
  // all nodes to the viewport. The persisted transform was captured
  // under whatever sidebar state the user left, so we apply it as-is.
  settleZoomFloor()
  const keptCamera = localView !== null ? (persistedGraphState.localCamera ?? persistedGraphState.camera) : persistedGraphState.camera
  const initialTransform = keptCamera ? zoomIdentity.translate(keptCamera.x, keptCamera.y).scale(keptCamera.k) : computeFitTransformFor()
  canvasSel.call(zoomBehavior.transform, initialTransform)
  if (localView === null && keptCamera === null) persistedGraphState.fitted = true

  // The panel's "Zoom to fit": the camera glides to the fit as a local graph's
  // does (`frameStep`); at once under reduced motion (U4 item H, D120).
  fitToViewportRef.current = () => {
    run.stopFraming()
    if (localView === null) persistedGraphState.fitted = true
    run.framing = true
    run.requestFrame()
  }

  const uninstallFraming = installFraming(run)

  return () => {
    uninstallFraming()
    fitToViewportRef.current = null
    canvasSel.on('.zoom', null)
    canvas.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('pointerdown', onBgPointerDown)
    canvas.removeEventListener('pointerup', onBgPointerUp)
    canvas.removeEventListener('mousedown', onMiddleDown)
  }
}
