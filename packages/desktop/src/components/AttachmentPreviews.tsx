import { isImageFileName } from '@aleph/shared'
import { assetUrl, fileLinksIn } from '../lib/render-links.js'

// A block's expanded image attachments, drawn under its text (A2,
// docs/plans/attachments.md): one bounded preview per image chip the user
// has expanded, in content order — clicking an image chip toggles its
// preview the way a pill's portal peeks, ephemeral and gone on reload. One
// component for every surface that shows a row's attachments, mounted in
// the row's `note` slot area by `OutlineItem` (rule §10). Clicking a
// preview opens it full size. A row whose whole text is one image link
// draws the image as the row instead (`AttachmentImage`).
interface AttachmentPreviewsProps {
  content: string
  /** The chip paths whose previews are open. */
  expanded: ReadonlySet<string>
  onOpenFullScreen: (path: string, label: string) => void
}

export function AttachmentPreviews({ content, expanded, onOpenFullScreen }: AttachmentPreviewsProps) {
  const images = fileLinksIn(content).filter(f => isImageFileName(f.path) && expanded.has(f.path))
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
          onClick={() => onOpenFullScreen(img.path, img.label)}
        />
      ))}
    </div>
  )
}
