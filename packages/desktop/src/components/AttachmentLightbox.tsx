import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { figureKindOf } from '@aleph/shared'
import { useEscapeLayer } from '../hooks/useEscapeLayer.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { useZoomPan } from '../hooks/useZoomPan.js'
import { isQuickLookSpace } from '../lib/quick-look.js'
import { popFrom } from '../lib/overlay-motion.js'
import { assetUrl } from '../lib/render-links.js'
import type { Point } from '../lib/zoom-pan.js'
import { Icon } from './Icon.js'
import { PdfViewer, type ViewerProps } from './PdfViewer.js'
import { ZoomControls } from './ZoomControls.js'
import { Button } from './buttons/Button.js'

// "Show full screen" (A2, docs/plans/attachments.md): the image over a
// frosted backdrop (D38), whole in the window, closed by Esc, its × or a
// click beside it. It zooms and pans (2026-11-17, `useZoomPan`): a click on
// the picture zooms in a step round the pointer and Alt-click out; the bar's
// buttons, Cmd+= and Cmd+- step too, every step to the next round level, so
// 100% is on the way; the wheel, a pinch or Cmd with the wheel zooms
// continuously round the pointer, and the wheel's horizontal motion is
// ignored; Cmd+0 fits; a drag moves a picture bigger than the window. A
// double-click is its two clicks and nothing more. A plain portal, no focus
// machinery. A PDF opens whole in Aleph's own viewer in its place (MD2,
// docs/plans/media-figures.md), which takes its own keys and clicks. Opened
// by Space on a selected row (`useQuickLook`), Space closes either as Esc
// does. Either arrives and leaves as every overlay does (D29, U4 Step 26):
// the backdrop fades in over `base` while the picture or the sheet grows
// from `from`, and an inert copy fades out over `quick`.

export function AttachmentLightbox({ path, label, hostId, place, passage, onClipped, spaceCloses = false, from, onClose }: ViewerProps) {
  const isPdf = figureKindOf(path) === 'pdf'
  useEffect(() => {
    if (isPdf) return
    const onKey = (e: KeyboardEvent) => {
      if (spaceCloses && isQuickLookSpace(e)) {
        e.stopPropagation()
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onClose, isPdf, spaceCloses])

  if (isPdf) {
    return (
      <PdfViewer
        path={path}
        label={label}
        hostId={hostId}
        place={place}
        passage={passage}
        onClipped={onClipped}
        spaceCloses={spaceCloses}
        from={from}
        onClose={onClose}
      />
    )
  }
  return <ImageViewer path={path} label={label} from={from} onClose={onClose} />
}

/** An image, whole in the window, zoomed and panned (`useZoomPan`). */
function ImageViewer({ path, label, from, onClose }: { path: string; label: string; from: Point | undefined; onClose: () => void }) {
  // Escape goes to the topmost overlay alone, through the stack: a dialog
  // opened over the image closes first.
  useEscapeLayer(onClose)
  const surface = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const zoom = useZoomPan(surface)
  // Closing leaves an inert copy that fades out over `quick` while the picture shrinks back towards `from` (D29).
  useOverlayLeave(surface)
  const { image, view, setImage } = zoom
  // An image already decoded fires no load once it mounts.
  useLayoutEffect(() => {
    const el = img.current
    if (el !== null && el.complete && el.naturalWidth > 0) setImage({ width: el.naturalWidth, height: el.naturalHeight })
  }, [setImage])

  // The pointer says what a press does: beside the image it closes; on it, a
  // click zooms in, or out with Alt held, and is the plain arrow where that
  // step can't go. A drag's grabbing hand comes with `is-panning`.
  const step = zoom.altHeld ? 'out' : 'in'
  const imageCursor = zoom.steps[step] ? `is-zoom-${step}` : 'is-no-step'
  return createPortal(
    <div
      ref={surface}
      className={`attachment-lightbox attachment-lightbox--image${zoom.panning ? ' is-panning' : ''}`}
      role="dialog"
      aria-label={label}
      onPointerDown={zoom.onPointerDown}
      onPointerMove={zoom.onPointerMove}
      onPointerUp={zoom.onPointerUp}
      onPointerCancel={zoom.onPointerUp}
      onClick={(e) => {
        if (zoom.wasDrag()) return
        if (e.target === e.currentTarget) onClose()
        else if (e.target === img.current) zoom.stepAt(e.altKey ? 'out' : 'in', { x: e.clientX, y: e.clientY })
      }}
    >
      <img
        ref={img}
        className={`attachment-lightbox-image ${imageCursor}${zoom.animating ? ' is-animating' : ''}${image !== null && view !== null ? ' is-placed' : ''}`}
        src={assetUrl(path)}
        alt={label}
        draggable={false}
        onLoad={(e) => {
          setImage({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
        }}
        style={
          image !== null && view !== null
            ? {
                width: image.width * view.scale,
                height: image.height * view.scale,
                transform: `translate(${view.x}px, ${view.y}px)`,
                ...growFrom(from, { left: view.x, top: view.y, width: image.width * view.scale, height: image.height * view.scale }),
              }
            : { visibility: 'hidden' }
        }
      />
      <div className="overlay-surface attachment-lightbox-bar">
        <ZoomControls scale={view?.scale ?? null} onZoomOut={zoom.zoomOut} onZoomIn={zoom.zoomIn} onFit={zoom.fit} fitTitle="Fit the window" />
      </div>
      <Button variant="ghost" size="chrome" iconOnly className="attachment-lightbox-close titlebar-btn" aria-label="Close" title="Close" onClick={onClose}>
        <Icon name="dismiss" size={16} />
      </Button>
    </div>,
    document.body,
  )
}

/**
 * Where the picture grows from as it arrives and shrinks back to as it
 * leaves (D29): the press that opened it, else its own middle. Its box sits
 * at the window's top left corner, placed by its `transform`, so the origin
 * is the point in the window's coordinates.
 */
function growFrom(from: Point | undefined, box: { left: number; top: number; width: number; height: number }): CSSProperties {
  const at = from ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  return { transformOrigin: `${Math.round(at.x)}px ${Math.round(at.y)}px`, '--pop-dy': popFrom(at, box).popDy } as CSSProperties
}
