import { useCallback, useEffect, useState } from 'react'
import { figureKindOf, hasFigure } from '@aleph/shared'
import { assetUrl, fileLinksIn, parseSoleFileLink } from '../lib/render-links.js'
import { firstPageRatio } from '../lib/pdf.js'
import { localDataService } from '../services/local-data-service.js'
import { AttachmentFigure } from './AttachmentFigure.js'
import { CollapsibleBody } from './CollapsibleBody.js'

// A block's figures, drawn under its text (A2, docs/plans/attachments.md;
// MD1, docs/plans/media-figures.md): one per `[[file:…]]` link to an image,
// a PDF, audio or video, in content order, each the same `AttachmentImage` the hover menu and resize thumb
// live on (rule §10). The chip in the text is the toggle: a sole image's
// figure opens by default — the chip stays on top, so the row always
// collapses down to it — and an image amid text opens on click. The open
// and close grow and shrink through `CollapsibleBody`, the same motion a
// link portal rides. Toggles are ephemeral, like a portal peek.
//
// A figure opens only PREPARED: its saved width fetched and its image
// decoded first, so the grow animation measures the real height. Opening
// against an image that decodes mid-animation is the stagger the
// asyncBelow note in BlockRowShell describes for portals.
interface AttachmentPreviewsProps {
  blockId: string
  content: string
  /** Per-path toggles; a path with none falls to its default. */
  overrides: ReadonlyMap<string, boolean>
  onOpenFullScreen: (path: string, label: string) => void
  /** The figure's Delete: remove this link from the row's text. */
  onRemoveLink: (path: string) => void
}

/** A video's size known, so its figure's height is (or a second gone by). */
function preloadVideo(url: string): Promise<void> {
  return new Promise(resolve => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    const done = () => resolve()
    video.addEventListener('loadedmetadata', done, { once: true })
    video.addEventListener('error', done, { once: true })
    setTimeout(done, 1000)
    video.src = url
  })
}

/** What a figure needs before it opens, so its grow measures its real height. */
function prepare(path: string): Promise<unknown> {
  const url = assetUrl(path)
  switch (figureKindOf(path)) {
    case 'pdf':
      return firstPageRatio(url).catch(() => null)
    case 'video':
      return preloadVideo(url)
    case 'audio':
      return Promise.resolve()
    default:
      return preloadImage(url)
  }
}

/** Decode `url` into the browser's cache; a failure still resolves, and
 *  the figure then shows the broken image it would have shown anyway. */
function preloadImage(url: string): Promise<void> {
  return new Promise(resolve => {
    const img = new Image()
    img.src = url
    img
      .decode()
      .catch(() => {})
      .finally(resolve)
  })
}

export function AttachmentPreviews({
  blockId,
  content,
  overrides,
  onOpenFullScreen,
  onRemoveLink,
}: AttachmentPreviewsProps) {
  // path → saved width, present once the width is known AND the image is
  // decoded. The map survives a close, so reopening is instant and a
  // resized width stays current through `onWidthSaved`.
  const [prepared, setPrepared] = useState<ReadonlyMap<string, number | null>>(() => new Map())
  const onWidthSaved = useCallback((path: string, width: number) => {
    setPrepared(prev => new Map(prev).set(path, width))
  }, [])

  const images = fileLinksIn(content).filter(f => hasFigure(f.path))
  const solePath = parseSoleFileLink(content)?.path ?? null
  const wantOpen = (path: string) => overrides.get(path) ?? path === solePath
  // One string the effect can key on: the paths that want preparing.
  const toPrepare = images
    .map(i => i.path)
    .filter(path => wantOpen(path) && !prepared.has(path))
  const toPrepareKey = toPrepare.join('\n')

  useEffect(() => {
    if (toPrepareKey === '') return
    let cancelled = false
    for (const path of toPrepareKey.split('\n')) {
      void (async () => {
        const [width] = await Promise.all([
          localDataService.getAssetWidth(blockId, path).catch(() => null),
          prepare(path),
        ])
        if (!cancelled) setPrepared(prev => (prev.has(path) ? prev : new Map(prev).set(path, width)))
      })()
    }
    return () => {
      cancelled = true
    }
  }, [blockId, toPrepareKey])

  if (images.length === 0) return null
  return (
    <div className="attachment-previews" contentEditable={false}>
      {images.map(img => (
        <CollapsibleBody
          key={img.path}
          open={wantOpen(img.path) && prepared.has(img.path)}
          className="attachment-previews-body"
        >
          <AttachmentFigure
            blockId={blockId}
            path={img.path}
            label={img.label}
            initialWidth={prepared.get(img.path) ?? null}
            onFullScreen={() => onOpenFullScreen(img.path, img.label)}
            onDelete={() => onRemoveLink(img.path)}
            onWidthSaved={onWidthSaved}
          />
        </CollapsibleBody>
      ))}
    </div>
  )
}
