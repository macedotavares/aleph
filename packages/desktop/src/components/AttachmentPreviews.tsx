import { useCallback, useEffect, useState } from 'react'
import { figureKindOf, present } from '@aleph/shared'
import { assetUrl, rowPreviewItems } from '../lib/render-links.js'
import { LinkCard } from './WebEmbed.js'
import { firstPageRatio } from '../lib/pdf-load.js'
import type { Point } from '../lib/zoom-pan.js'
import { localDataService } from '../services/local-data-service.js'
import { AttachmentFigure } from './AttachmentFigure.js'
import { CollapsibleBody } from './CollapsibleBody.js'

// A block's figures, drawn under its text (A2, docs/plans/attachments.md;
// MD1, docs/plans/media-figures.md): one per `[[file:…]]` link to an image,
// a PDF, audio or video, in content order, each the same `AttachmentImage` the hover menu and resize thumb
// live on (rule §10). Among them, in the same order, the card of each web
// link of the row that is open, the link alone on the row or amid its text
// (`links`, docs/plans/web-link-pill.md, your answers of 2026-11-17): it
// starts closed, its toolbar shows and removes it, one added automatically
// opens as its link lands, kept per view as a figure's open is. The chip in the text is the toggle: a sole image's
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
  /** Whether `path`'s figure is open: the row's, from the collapse store. */
  isOpen: (path: string) => boolean
  onOpenFullScreen: (path: string, label: string, from: Point) => void
  /** The figure's Delete: remove this link from the row's text. */
  onRemoveLink: (path: string) => void
  /** The row's web links: which cards are open, the ×, and the bare address that is the row's whole text, which takes its page's title as its label. */
  links?: { isOpen: (href: string) => boolean; onClose: (href: string) => void; bare: string | null } | undefined
}

/** A video's size known, so its figure's height is (or a second gone by). */
function preloadVideo(url: string): Promise<void> {
  return new Promise(resolve => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    const done = () => { resolve() }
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
      return firstPageRatio(url).catch(() => /* why: no ratio read, so the figure opens at its default shape. */ null)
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
      .catch(() => { /* why: an image that won't decode shows the broken image it would have shown anyway. */ })
      .finally(resolve)
  })
}

export function AttachmentPreviews({
  blockId,
  content,
  isOpen,
  onOpenFullScreen,
  onRemoveLink,
  links,
}: AttachmentPreviewsProps) {
  // path → saved width, present once the width is known AND the image is
  // decoded. The map survives a close, so reopening is instant and a
  // resized width stays current through `onWidthSaved`.
  const [prepared, setPrepared] = useState<ReadonlyMap<string, number | null>>(() => new Map())
  const onWidthSaved = useCallback((path: string, width: number) => {
    setPrepared(prev => new Map(prev).set(path, width))
  }, [])

  const items = rowPreviewItems(content).filter((item) => item.kind === 'file' || links !== undefined)
  const images = items.flatMap((item) => (item.kind === 'file' ? [item] : []))
  const wantOpen = isOpen
  // One string the effect can key on: the paths that want preparing.
  const toPrepare = images
    .map(i => i.path)
    .filter(path => wantOpen(path) && !prepared.has(path))
  const toPrepareKey = toPrepare.join('\n')

  useEffect(() => {
    if (toPrepareKey === '') return
    let cancelled = false as boolean
    for (const path of toPrepareKey.split('\n')) {
      void (async () => {
        const [width] = await Promise.all([
          localDataService.getAssetWidth(blockId, path).catch(() => /* why: no kept width, so the figure opens at its natural size. */ null),
          prepare(path),
        ])
        if (!cancelled) setPrepared(prev => (prev.has(path) ? prev : new Map(prev).set(path, width)))
      })()
    }
    return () => {
      cancelled = true
    }
  }, [blockId, toPrepareKey])

  if (items.length === 0) return null
  return (
    <div className="attachment-previews" contentEditable={false}>
      {items.map((img) =>
        img.kind === 'link' ? (
          <CollapsibleBody key={`link:${img.href}`} open={present(links).isOpen(img.href)} className="attachment-previews-body">
            <div className="web-embed" data-href={img.href}>
              <LinkCard url={img.href} blockId={blockId} bare={present(links).bare === img.href} onRemove={() => { present(links).onClose(img.href) }} />
            </div>
          </CollapsibleBody>
        ) : (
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
            onFullScreen={(from) => { onOpenFullScreen(img.path, img.label, from) }}
            onDelete={() => { onRemoveLink(img.path) }}
            onWidthSaved={onWidthSaved}
          />
        </CollapsibleBody>
        ),
      )}
    </div>
  )
}
