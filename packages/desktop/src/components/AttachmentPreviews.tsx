import { isImageFileName } from '@aleph/shared'
import { assetUrl, fileLinksIn } from '../lib/render-links.js'

// A block's image attachments, drawn under its text (A1,
// docs/plans/attachments.md): one bounded preview per `[[file:…]]` image
// link in the row's content, in order. One component for every surface that
// shows a row's attachments, mounted in the row's `note` slot area by
// `OutlineItem` (rule §10) — the chip in the text is the editing handle,
// and this is its picture. The hover menu, the lightbox and the resize
// thumb are A2.
interface AttachmentPreviewsProps {
  content: string
}

export function AttachmentPreviews({ content }: AttachmentPreviewsProps) {
  const images = fileLinksIn(content).filter(f => isImageFileName(f.path))
  if (images.length === 0) return null
  return (
    <div className="attachment-previews" contentEditable={false}>
      {images.map(img => (
        <img
          key={img.path}
          className="attachment-preview"
          src={assetUrl(img.path)}
          alt={img.label}
          loading="lazy"
          draggable={false}
        />
      ))}
    </div>
  )
}
