import { useCallback, useEffect, useRef, useState } from 'react'
import {
  canStep,
  fitView,
  holdView,
  overflows,
  panBy,
  scaleLimits,
  stepScale,
  wheelZoomFactor,
  zoomTo,
  type Point,
  type Size,
  type View,
  type ZoomStep,
} from '../lib/zoom-pan.js'

// The image viewer's zoom and pan (`AttachmentLightbox`, `lib/zoom-pan.ts`):
// a click on the picture steps in round the pointer and Alt-click steps out,
// and every step, the bar's and Cmd+= and Cmd+- too, goes to the next round
// level (`stepScale`), so 100% is on the way. The wheel's vertical motion, a
// pinch and Cmd with the wheel zoom continuously round the pointer, and the
// wheel's horizontal motion does nothing; a drag moves a picture bigger than
// the window; Cmd+0 fits, as in the PDF viewer.

/** How far a press moves before it is a drag, not a click. */
const DRAG_SLOP = 4

const windowSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight })

/** `view` one step of the round levels on (`stepScale`), the pixel under `at` staying under it. */
const stepped = (view: View, step: ZoomStep, at: Point, image: Size, frame: Size): View =>
  zoomTo(view, stepScale(view.scale, step, scaleLimits(image, frame)), at, image, frame)

interface Shown {
  view: View
  /** A step (a button, a key, a click) eases; a pinch, the wheel and a drag follow each event. */
  animating: boolean
  /** The view is the fit: a resize fits again. */
  fitted: boolean
}

export interface ZoomPan {
  /** The image's own size, once loaded. */
  image: Size | null
  view: View | null
  animating: boolean
  /** Which steps a click can still take from here. */
  steps: Record<ZoomStep, boolean>
  /** Alt is held: a click steps out. */
  altHeld: boolean
  /** A drag is moving the image. */
  panning: boolean
  setImage: (size: Size) => void
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  /** A click's step round the pointer; nothing where it can't go. */
  stepAt: (step: ZoomStep, at: Point) => void
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: (e: React.PointerEvent) => void
  /** Whether the press that ends in this click was a drag; read once a click. */
  wasDrag: () => boolean
}

export function useZoomPan(surface: React.RefObject<HTMLElement | null>): ZoomPan {
  const [image, setImageState] = useState<Size | null>(null)
  const [frame, setFrameState] = useState<Size>(windowSize)
  const [shown, setShownState] = useState<Shown | null>(null)
  const [panning, setPanning] = useState(false)
  // What the listeners read, written as each is set: two wheel events in one
  // frame both build on the view the first made.
  const live = useRef<{ image: Size | null; frame: Size; shown: Shown | null }>({ image: null, frame: windowSize(), shown: null })
  const setShown = useCallback((next: Shown) => {
    live.current.shown = next
    setShownState(next)
  }, [])
  const setFrame = useCallback((next: Size) => {
    live.current.frame = next
    setFrameState(next)
  }, [])

  const setImage = useCallback((size: Size) => {
    live.current.image = size
    setImageState(size)
    setShown({ view: fitView(size, live.current.frame), animating: false, fitted: true })
  }, [setShown])

  // A resize keeps the fit a fit, and any other view inside the window.
  useEffect(() => {
    const onResize = () => {
      const next = windowSize()
      setFrame(next)
      const { image: img, shown: s } = live.current
      if (img === null || s === null) return
      setShown({ view: s.fitted ? fitView(img, next) : holdView(s.view, img, next), animating: false, fitted: s.fitted })
    }
    window.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize) }
  }, [setFrame, setShown])

  const show = useCallback((make: (view: View, img: Size, size: Size) => View, animating: boolean) => {
    const { image: img, frame: size, shown: s } = live.current
    if (img === null || s === null) return
    const view = make(s.view, img, size)
    if (view.scale === s.view.scale && view.x === s.view.x && view.y === s.view.y) return
    setShown({ view, animating, fitted: false })
  }, [setShown])

  const centre = (): Point => ({ x: live.current.frame.width / 2, y: live.current.frame.height / 2 })
  const zoomIn = useCallback(() => { show((v, img, size) => stepped(v, 'in', centre(), img, size), true) }, [show])
  const zoomOut = useCallback(() => { show((v, img, size) => stepped(v, 'out', centre(), img, size), true) }, [show])
  const fit = useCallback(() => {
    const { image: img, frame: size } = live.current
    if (img !== null) setShown({ view: fitView(img, size), animating: true, fitted: true })
  }, [setShown])

  const stepAt = useCallback((step: ZoomStep, at: Point) => {
    show((v, img, size) => canStep(v, img, size)[step] ? stepped(v, step, at, img, size) : v, true)
  }, [show])

  // The wheel zooms round the pointer by its vertical motion, as a pinch
  // (Ctrl) and Cmd with the wheel do; its horizontal motion is ignored.
  // Its listener can't be passive, or the window's own zoom would take a pinch.
  useEffect(() => {
    const el = surface.current
    if (el === null) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.deltaY === 0) return
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? live.current.frame.height : 1
      const factor = wheelZoomFactor(e.deltaY * unit)
      show((v, img, size) => zoomTo(v, v.scale * factor, { x: e.clientX, y: e.clientY }, img, size), false)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { el.removeEventListener('wheel', onWheel) }
  }, [surface, show])

  // Alt held, for the pointer's minus; a window that loses the keyboard
  // never hears the key come up, so blur lets go.
  const [altHeld, setAltHeld] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(e.type === 'keydown')
    }
    const onBlur = () => { setAltHeld(false) }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // Cmd+= and Cmd+- step, Cmd+0 fits, captured at the window as Escape is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const run = e.key === '=' || e.key === '+' ? zoomIn : e.key === '-' ? zoomOut : e.key === '0' ? fit : null
      if (run === null) return
      e.stopPropagation()
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true) }
  }, [zoomIn, zoomOut, fit])

  // A drag pans from where it started, and its release zooms and closes
  // nothing; a press that never moves past the slop stays a click.
  const press = useRef<{ id: number; x: number; y: number; view: View; dragging: boolean } | null>(null)
  const dragged = useRef(false)
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const s = live.current.shown
    if (e.button !== 0 || s === null || (e.target as Element).closest('button, .attachment-lightbox-bar') !== null) return
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, view: s.view, dragging: false }
    dragged.current = false
  }, [])
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const p = press.current
    if (p?.id !== e.pointerId) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.dragging) {
      if (Math.hypot(dx, dy) < DRAG_SLOP) return
      p.dragging = true
      dragged.current = true
      ;(e.currentTarget).setPointerCapture(e.pointerId)
      const { image: img, frame: size } = live.current
      setPanning(img !== null && overflows(p.view, img, size))
    }
    show((_v, img, size) => panBy(p.view, dx, dy, img, size), false)
  }, [show])
  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const p = press.current
    if (p?.id !== e.pointerId) return
    press.current = null
    if (p.dragging) {
      ;(e.currentTarget).releasePointerCapture(e.pointerId)
      setPanning(false)
    }
  }, [])
  const wasDrag = useCallback(() => {
    const was = dragged.current
    dragged.current = false
    return was
  }, [])

  return {
    image,
    view: shown?.view ?? null,
    animating: shown?.animating ?? false,
    steps: image !== null && shown !== null ? canStep(shown.view, image, frame) : { in: false, out: false },
    altHeld,
    panning,
    setImage,
    zoomIn,
    zoomOut,
    fit,
    stepAt,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    wasDrag,
  }
}
