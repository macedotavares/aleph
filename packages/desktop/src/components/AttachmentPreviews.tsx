import { isImageFileName } from '@aleph/shared'
import { fileLinksIn, parseSoleFileLink } from '../lib/render-links.js'
import { AttachmentImage } from './AttachmentImage.js'
import { CollapsibleBody } from './CollapsibleBody.js'

// A block's image figures, drawn under its text (A2,
// docs/plans/attachments.md): one per `[[file:…]]` image link, in content
// order, each the same `AttachmentImage` the hover menu and resize thumb
// live on (rule §10). The chip in the text is the toggle: a sole image's
// figure opens by default — the chip stays on top, so the row always
// collapses down to it — and an image amid text opens on click. The
// open and close grow and shrink through `CollapsibleBody`, the same
// motion a link portal rides. Toggles are ephemeral, like a portal peek.
interface AttachmentPreviewsProps {
  blockId: string
  content: string
  /** Per-path toggles; a path with none falls to its default. */
  overrides: ReadonlyMap<string, boolean>
  onOpenFullScreen: (path: string, label: string) => void
  /** The figure's Delete: remove this link from the row's text. */
  onRemoveLink: (path: string) => void
}

export function AttachmentPreviews({
  blockId,
  content,
  overrides,
  onOpenFullScreen,
  onRemoveLink,
}: AttachmentPreviewsProps) {
  const images = fileLinksIn(content).filter(f => isImageFileName(f.path))
  if (images.length === 0) return null
  const solePath = parseSoleFileLink(content)?.path ?? null
  return (
    <div className="attachment-previews" contentEditable={false}>
      {images.map(img => (
        <CollapsibleBody
          key={img.path}
          open={overrides.get(img.path) ?? img.path === solePath}
          className="attachment-previews-body"
        >
          <AttachmentImage
            blockId={blockId}
            path={img.path}
            label={img.label}
            onFullScreen={() => onOpenFullScreen(img.path, img.label)}
            onDelete={() => onRemoveLink(img.path)}
          />
        </CollapsibleBody>
      ))}
    </div>
  )
}
