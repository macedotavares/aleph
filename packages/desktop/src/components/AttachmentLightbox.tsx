import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { assetUrl } from '../lib/render-links.js'

// "Show full screen" (A2, docs/plans/attachments.md): the image at full
// size over a frosted backdrop (D38), closed by Esc or any click. A plain
// portal, no focus machinery: the one gesture is "look, then dismiss".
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

  return createPortal(
    <div className="attachment-lightbox" onClick={onClose} role="dialog" aria-label={label}>
      <img src={assetUrl(path)} alt={label} draggable={false} />
    </div>,
    document.body,
  )
}
