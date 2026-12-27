import { zoomIdentity, zoomTransform } from 'd3-zoom'
import { persistedGraphState } from '../../hooks/useGraphSettings.js'
import { GRAPH_ZOOM_MAX, labelFullZoom } from '../../lib/graph-labels.js'
import { prefersReducedMotion } from '../../lib/motion.js'
import type { GraphRun } from './run.js'

/**
 * The Graph's focus: "Show in graph" centres a node at the zoom its label
 * needs and rings it for a few seconds, the local graph's return selects
 * its last focus on the map, the camera frames a local graph as it
 * settles, and a search lights its matches and frames them. Its cleanup
 * empties the focus's and the search's appliers and the ring's timer.
 */
export function installFocus(run: GraphRun): () => void {
  const { canvas, shape, localView, n, scene, viewSize, canvasSel, zoomBehavior, names } = run
  const { tuningRef, applyFocusRef, applySearchRef, returnToRef } = run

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
    const t = zoomIdentity.translate(cx - k * Number(scene.x[i]), cy - k * Number(scene.y[i])).scale(k)
    run.letGoOfView()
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
    const around = run.aroundNode(i).nodes.map((j) => Number(shape.slots[j]))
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
    const i = returnSlot < shape.indexOf.length ? Number(shape.indexOf[returnSlot]) : -1
    if (i >= 0 && scene.hidden[i] === 0) {
      run.selected = i
      run.applyHover(i)
      const { w, h } = viewSize()
      const insets = run.getViewportInsets()
      const sx = Number(scene.x[i]) * run.camera.k + run.camera.x
      const sy = Number(scene.y[i]) * run.camera.k + run.camera.y
      if (sx < insets.left || sx > w - insets.right || sy < insets.top || sy > h - insets.bottom) {
        void names.want(run.aroundNode(i).nodes.map((j) => Number(shape.slots[j]))).then(() => {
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
    const ease = prefersReducedMotion() ? 1 : 0.16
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
  let searchFrom: { view: ReturnType<typeof zoomTransform>; fitted: boolean } | null = null
  applySearchRef.current = (matches, searching) => {
    if (matches.size === 0) {
      scene.matches = null
      if (searching && searchFrom !== null) {
        canvasSel.call(zoomBehavior.transform, searchFrom.view)
        // Aleph's own fit again, if it was: a switch may have moved the graph since.
        if (searchFrom.fitted) {
          persistedGraphState.fitted = true
          run.frameWhole()
        }
      }
      searchFrom = null
      run.requestFrame()
      return
    }
    // Clear the focus highlight if both are active — search wins.
    clearFocusHighlight()
    const matched = new Set([...matches].filter((i) => i < n))
    scene.matches = matched
    // A match whose level hasn't come stands nowhere yet.
    const framed = new Set([...matched].filter((i) => scene.hidden[i] === 0))
    if (framed.size > 0) {
      if (searchFrom === null) searchFrom = { view: zoomTransform(canvas), fitted: localView === null && persistedGraphState.fitted }
      run.letGoOfView()
      canvasSel.call(zoomBehavior.transform, run.computeFitTransformFor(framed, 2.5))
    }
    run.requestFrame()
  }

  return () => {
    applyFocusRef.current = null
    applySearchRef.current = null
    if (focusClearTimer != null) clearTimeout(focusClearTimer)
  }
}
