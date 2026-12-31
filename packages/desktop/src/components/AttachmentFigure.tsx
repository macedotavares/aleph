import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { figureKindOf } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { assetUrl } from '../lib/render-links.js'
import { drawFirstPage, knownPageRatio } from '../lib/pdf.js'
import type { Point } from '../lib/zoom-pan.js'
import { Icon } from './Icon.js'
import { Button } from './buttons/Button.js'

// An attachment's figure (A2, docs/plans/attachments.md; MD1,
// docs/plans/media-figures.md): the one rendering of a file under its
// chip's row, sole link or amid text alike (rule §10), at a default size
// capped by the preview token. Its kind is the file's: an image; a PDF's
// first page; audio or video with the platform's controls. An image or a
// PDF is its own lightbox trigger: the pointer is a magnifier, a click
// anywhere on it enlarges (a PDF opens whole). Hover shows the menu (Show in Finder, and Delete — the
// link, never the bytes) and the right-edge thumb that drags the width
// between a minimum and the row's full width. The dragged width persists
// per block and path in SQLite beside graph positions, a local convenience
// outside history (decided 2026-10-02).
//
// The width arrives as a prop: `AttachmentPreviews` fetches it and decodes
// the image BEFORE the body's open animation runs, so the grow measures
// the figure's real height instead of an empty frame that fills in
// mid-animation (the stagger the portal's asyncBelow note describes).

const MIN_WIDTH = 80

interface AttachmentFigureProps {
  blockId: string
  path: string
  label: string
  /** The saved width, fetched by the parent before the figure opens. */
  initialWidth: number | null
  onFullScreen: (from: Point) => void
  /** The hover menu's Delete; a figure without it offers none (the image page). */
  onDelete?: (() => void) | undefined
  /** A thumb drag ended; the parent keeps its copy of the width current. */
  onWidthSaved: (path: string, width: number) => void
}

/** A PDF's first page, drawn at the figure's width (MD1). */
function PdfFirstPage({ path, label }: { path: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const canvas = canvasRef.current
    const frame = canvas?.parentElement
    if (!canvas || !frame) return
    const observer = new ResizeObserver(() => { setWidth(Math.round(frame.getBoundingClientRect().width)) })
    observer.observe(frame)
    return () => { observer.disconnect() }
  }, [])
  useEffect(() => {
    if (width === 0 || !canvasRef.current) return
    void drawFirstPage(assetUrl(path), canvasRef.current, width).catch(() => { /* why: a page that won't draw leaves the frame empty; the file is still there to open. */ })
  }, [path, width])
  // Its frame takes the page's shape at once, so the figure opens at its
  // height (the ratio was read before it opened).
  return (
    <canvas
      ref={canvasRef}
      className="attachment-figure-pdf"
      style={{ aspectRatio: String(knownPageRatio(assetUrl(path))) }}
      role="img"
      aria-label={label}
    />
  )
}

export function AttachmentFigure({
  blockId,
  path,
  label,
  initialWidth,
  onFullScreen,
  onDelete,
  onWidthSaved,
}: AttachmentFigureProps) {
  const kind = figureKindOf(path) ?? 'image'
  // Audio and video take clicks on their own controls; nothing enlarges.
  const enlarges = kind === 'image' || kind === 'pdf'
  // null is the default size.
  const [width, setWidth] = useState<number | null>(initialWidth)
  const figureRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)
  // A thumb drag's release fires a click on the figure (mousedown and
  // mouseup land on different children, so the browser clicks their common
  // ancestor), and the figure's click is the lightbox. Swallow that one.
  const suppressClick = useRef(false)

  const onThumbPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const figure = figureRef.current
    if (!figure) return
    e.preventDefault()
    e.stopPropagation()
    drag.current = { startX: e.clientX, startWidth: figure.getBoundingClientRect().width }
    // The figure's flex parents shrink to it; the previews line spans the row.
    const line = figure.closest('.attachment-previews')
    const maxWidth = line ? line.getBoundingClientRect().width : Number.POSITIVE_INFINITY

    const onMove = (ev: PointerEvent) => {
      if (!drag.current) return
      const next = Math.min(maxWidth, Math.max(MIN_WIDTH, drag.current.startWidth + (ev.clientX - drag.current.startX)))
      setWidth(next)
    }
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (!drag.current) return
      const next = Math.min(maxWidth, Math.max(MIN_WIDTH, drag.current.startWidth + (ev.clientX - drag.current.startX)))
      drag.current = null
      setWidth(next)
      void localDataService.setAssetWidth(blockId, path, Math.round(next))
      onWidthSaved(path, Math.round(next))
      suppressClick.current = true
      // In case the release lands where no click follows (outside the
      // window), the flag must never eat a later, real click.
      setTimeout(() => { suppressClick.current = false }, 150)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [blockId, path, onWidthSaved])

  return (
    <div
      className={`attachment-image attachment-figure--${kind}`}
      ref={figureRef}
      style={width === null ? undefined : { width: `${width}px` }}
      data-sized={width === null ? undefined : 'true'}
      contentEditable={false}
      // On the figure, so a click that starts and ends anywhere on the
      // image opens it, whichever child the browser resolves the pair to.
      onClick={e => {
        if (suppressClick.current) {
          suppressClick.current = false
          return
        }
        const t = e.target as HTMLElement
        if (t.closest('.attachment-image-btn') || t.closest('.attachment-image-thumb')) return
        if (enlarges) onFullScreen({ x: e.clientX, y: e.clientY })
      }}
    >
      {kind === 'pdf' ? (
        <PdfFirstPage path={path} label={label} />
      ) : kind === 'audio' ? (
        <audio src={assetUrl(path)} controls preload="metadata" aria-label={label} />
      ) : kind === 'video' ? (
        <video src={assetUrl(path)} controls preload="metadata" aria-label={label} />
      ) : (
        <img src={assetUrl(path)} alt={label} draggable={false} />
      )}
      <div className="attachment-image-menu">
        <Button
          variant="ghost"
          size="small"
          iconOnly
          className="attachment-image-btn"
          aria-label="Show in Finder"
          title="Show in Finder"
          onClick={() => void localDataService.revealAsset(path)}
        >
          <Icon name="folder_open" size={16} />
        </Button>
        {onDelete !== undefined && (
          <Button
            variant="ghost"
            size="small"
            iconOnly
            className="attachment-image-btn"
            aria-label="Delete"
            title="Delete"
            onClick={onDelete}
          >
            <Icon name="delete" size={16} />
          </Button>
        )}
      </div>
      <div className="attachment-image-thumb" onPointerDown={onThumbPointerDown} aria-label="Resize" />
    </div>
  )
}
