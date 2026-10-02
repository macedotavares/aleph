import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { assetUrl } from '../lib/render-links.js'
import { Icon } from './Icon.js'

// An image attachment's figure (A2, docs/plans/attachments.md): the one
// rendering of an image under its chip's row, sole link or amid text alike
// (rule §10) — at a default size capped by the preview token. The image is
// its own lightbox trigger: the pointer is a magnifier, a click anywhere
// on it enlarges. Hover shows the menu (Show in Finder, and Delete — the
// link, never the bytes) and the right-edge thumb that drags the width
// between a minimum and the row's full width. The dragged width persists
// per block and path in SQLite beside graph positions, a local convenience
// outside history (decided 2026-10-02).

const MIN_WIDTH = 80

interface AttachmentImageProps {
  blockId: string
  path: string
  label: string
  onFullScreen: () => void
  onDelete: () => void
}

export function AttachmentImage({ blockId, path, label, onFullScreen, onDelete }: AttachmentImageProps) {
  // undefined while loading, null for the default size.
  const [width, setWidth] = useState<number | null | undefined>(undefined)
  const figureRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .getAssetWidth(blockId, path)
      .then(w => { if (!cancelled) setWidth(w) })
      .catch(() => { if (!cancelled) setWidth(null) })
    return () => { cancelled = true }
  }, [blockId, path])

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
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [blockId, path])

  // Before the width loads, render nothing: a frame at the default size
  // that then jumps to the saved width is worse than one empty frame.
  if (width === undefined) return <div className="attachment-image" ref={figureRef} />

  return (
    <div
      className="attachment-image"
      ref={figureRef}
      style={width === null ? undefined : { width: `${width}px` }}
      data-sized={width === null ? undefined : 'true'}
      contentEditable={false}
      // On the figure, so a click that starts and ends anywhere on the
      // image opens it, whichever child the browser resolves the pair to.
      onClick={e => {
        const t = e.target as HTMLElement
        if (t.closest('.attachment-image-btn') || t.closest('.attachment-image-thumb')) return
        onFullScreen()
      }}
    >
      <img src={assetUrl(path)} alt={label} draggable={false} />
      <div className="attachment-image-menu">
        <button
          type="button"
          className="attachment-image-btn"
          aria-label="Show in Finder"
          title="Show in Finder"
          onClick={() => void localDataService.revealAsset(path)}
        >
          <Icon name="folder_open" size={16} />
        </button>
        <button
          type="button"
          className="attachment-image-btn"
          aria-label="Delete"
          title="Delete"
          onClick={onDelete}
        >
          <Icon name="delete" size={16} />
        </button>
      </div>
      <div className="attachment-image-thumb" onPointerDown={onThumbPointerDown} aria-label="Resize" />
    </div>
  )
}
