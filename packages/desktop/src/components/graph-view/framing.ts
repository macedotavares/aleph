import { zoomIdentity } from 'd3-zoom'
import { persistedGraphState } from '../../hooks/useGraphSettings.js'
import { aimFraming, boundsOf, centredOn, FIT_ZOOM_MOST, fitZoom, framingFrame, newFraming, type Box, type Framing } from '../../lib/graph-framing.js'
import { prefersReducedMotion } from '../../lib/motion.js'
import type { GraphRun } from './run.js'

/** Whether a room has any space: none in a window narrower than the sidebar and a fit's padding. */
const hasSpace = (room: Box) => room.maxX > room.minX && room.maxY > room.minY

/**
 * The view on the whole graph, while it is Aleph's own fit
 * (`persistedGraphState.fitted`): as the layout moves the graph, the camera
 * glides to the fit of the places the nodes are going to, on their own
 * spring, so both come to rest together (backlog #2115). A pan, a zoom, a
 * search and "Show in graph" let go of it, and Zoom to fit takes it back; a
 * node dragged stops it for the movement under way. A local graph frames
 * itself (`frameStep`, focus.ts).
 */
export function installFraming(run: GraphRun): () => void {
  const { localView, scene, n, canvasSel, zoomBehavior } = run
  let framing: Framing | null = null

  function stopFraming() {
    framing = null
    if (localView === null) run.framing = false
  }
  run.stopFraming = stopFraming

  function letGoOfView() {
    framing = null
    run.framing = false
    if (localView === null) persistedGraphState.fitted = false
  }
  run.letGoOfView = letGoOfView

  // Where the framing ends: the fit of the glide's targets, or of the
  // places themselves with no glide. The zoom's floor makes way for it, as
  // it does at an open.
  function aimView() {
    if (framing === null) return
    const room = run.freeRoom()
    if (!hasSpace(room)) return
    const box = boundsOf(run.glide === null ? scene : { x: run.glide.tx, y: run.glide.ty }, n)
    const fit = fitZoom(box, room)
    if (fit < run.zoomFloor) run.settleZoomFloor(fit)
    aimFraming(framing, centredOn(box, room, Math.min(FIT_ZOOM_MOST, fit)), room)
  }
  run.aimView = aimView

  function frameWhole() {
    if (localView !== null || !persistedGraphState.fitted) return
    if (framing === null) {
      const room = run.freeRoom()
      if (!hasSpace(room)) return
      run.framing = false
      framing = newFraming(run.camera, room)
    }
    aimView()
  }
  run.frameWhole = frameWhole

  function frameView(now: number): boolean {
    if (framing === null) return false
    const room = run.freeRoom()
    if (!hasSpace(room)) return false
    const { camera, step } = framingFrame(framing, now, room, prefersReducedMotion())
    if (camera.k !== run.camera.k || camera.x !== run.camera.x || camera.y !== run.camera.y) {
      zoomBehavior.transform(canvasSel, zoomIdentity.translate(camera.x, camera.y).scale(camera.k))
    }
    if (step !== 'moving' && run.moving === null) framing = null
    return step === 'moving'
  }
  run.frameView = frameView

  // An open, and a build after a write: the view follows what the layout is about to do.
  frameWhole()

  return () => {
    framing = null
  }
}
