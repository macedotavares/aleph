import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { figureKindOf } from '@aleph/shared'
import { assetUrl } from '../lib/render-links.js'
import { Icon } from './Icon.js'

// "Show full screen" (A2, docs/plans/attachments.md): the image at full
// size over a frosted backdrop (D38), closed by Esc or any click. A plain
// portal, no focus machinery: the one gesture is "look, then dismiss".
// A PDF opens whole in Chromium's viewer in its place (MD1,
// docs/plans/media-figures.md), closed by Esc, its close button or a click
// beside it: a click inside is the viewer's.
interface AttachmentLightboxProps {
  path: string
  label: string
  onClose: () => void
}

export function AttachmentLightbox({ path, label, onClose }: AttachmentLightboxProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  if (figureKindOf(path) === 'pdf') {
    return createPortal(
      <div className="attachment-lightbox attachment-lightbox--pdf" onClick={onClose} role="dialog" aria-label={label}>
        <iframe className="attachment-lightbox-pdf" src={assetUrl(path)} aria-label={label} />
        <button
          type="button"
          className="attachment-lightbox-close titlebar-btn"
          aria-label="Close"
          title="Close"
          onClick={onClose}
        >
          <Icon name="dismiss" size={16} />
        </button>
      </div>,
      document.body,
    )
  }
  return createPortal(
    <div className="attachment-lightbox" onClick={onClose} role="dialog" aria-label={label}>
      <img src={assetUrl(path)} alt={label} draggable={false} />
    </div>,
    document.body,
  )
}
