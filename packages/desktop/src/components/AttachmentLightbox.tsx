import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { figureKindOf, type NoterPlace } from '@aleph/shared'
import { assetUrl } from '../lib/render-links.js'
import { PdfViewer } from './PdfViewer.js'

// "Show full screen" (A2, docs/plans/attachments.md): the image at full
// size over a frosted backdrop (D38), closed by Esc or any click. A plain
// portal, no focus machinery: the one gesture is "look, then dismiss".
// A PDF opens whole in Aleph's own viewer in its place (MD2,
// docs/plans/media-figures.md), which takes its own keys and clicks.
interface AttachmentLightboxProps {
  path: string
  label: string
  /** The row whose file this is: a passage clipped from a PDF lands under it. */
  hostId: string
  /** A PDF opens there, scrolled to the place; with `passage`, the passage washed. */
  place?: NoterPlace | undefined
  passage?: string | undefined
  /** A passage was clipped under the host: its row shows its children. */
  onClipped?: (() => void) | undefined
  onClose: () => void
}

export function AttachmentLightbox({ path, label, hostId, place, passage, onClipped, onClose }: AttachmentLightboxProps) {
  const isPdf = figureKindOf(path) === 'pdf'
  useEffect(() => {
    if (isPdf) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, isPdf])

  if (isPdf) {
    return <PdfViewer path={path} label={label} hostId={hostId} place={place} passage={passage} onClipped={onClipped} onClose={onClose} />
  }
  return createPortal(
    <div className="attachment-lightbox" onClick={onClose} role="dialog" aria-label={label}>
      <img src={assetUrl(path)} alt={label} draggable={false} />
    </div>,
    document.body,
  )
}
