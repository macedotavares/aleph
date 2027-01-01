// The page of a file node: an image row or a file row, hoisted
// (docs/plans/clones-pills-links.md, Miguel's answers of 2026-10-04). Its
// title is the file's name as plain text, the extension shown and locked,
// and renaming it renames the file, every link to it following. The image
// shows under the title; any other file, its chip, which opens it.

import { useCallback, useEffect, useRef, useState } from 'react'
import { hasFigure } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { AttachmentFigure } from './AttachmentFigure.js'
import { AttachmentLightbox } from './AttachmentLightbox.js'
import { useSpellcheck } from '../lib/spellcheck.js'
import { takeInvitationPaste } from '../lib/invitation-paste.js'
import type { Point } from '../lib/zoom-pan.js'
import { useHandOver } from '../hooks/useHandOver.js'

/** A file name's stem and extension: `beach.png` → `beach`, `.png`. */
function splitName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? { stem: name.slice(0, dot), ext: name.slice(dot) } : { stem: name, ext: '' }
}

/** The hoisted title of a file node: the stem typed over, the extension kept. */
export function FileNodeTitle({ path }: { path: string }) {
  const spellcheck = useSpellcheck()
  const { stem, ext } = splitName(path.slice(path.lastIndexOf('/') + 1))
  const stemRef = useRef<HTMLSpanElement>(null)
  const settled = useRef(false)
  useEffect(() => {
    settled.current = false
    if (stemRef.current && stemRef.current.textContent !== stem) stemRef.current.textContent = stem
  }, [stem])

  const restore = useCallback(() => {
    if (stemRef.current) stemRef.current.textContent = stem
  }, [stem])
  // The typed name sent; null with none to send, an empty or unchanged one.
  const rename = useCallback(() => {
    if (settled.current) return null
    const typed = (stemRef.current?.textContent ?? '').trim()
    if (typed === '' || typed === stem) return null
    settled.current = true
    // A name already taken takes the next free one (`renameAsset`).
    return localDataService.renameAsset(path, `${typed}${ext}`).catch(() => {
      settled.current = false
      restore()
    })
  }, [path, stem, ext, restore])
  // Before the window goes, with the caret still here (`lib/hand-over.ts`).
  useHandOver(rename)
  const commit = useCallback(() => {
    if (rename() === null && !settled.current) restore()
  }, [rename, restore])

  return (
    <div className="hoist-title hoist-title--file">
      <span
        ref={stemRef}
        className="hoist-title-stem"
        // A true editable, so the canvas reads a press on it as text and
        // the drawn caret takes it; a paste lands as one line of plain text.
        contentEditable
        suppressContentEditableWarning
        spellCheck={spellcheck}
        onPaste={(e) => {
          e.preventDefault()
          if (takeInvitationPaste(e)) return // An invitation link opens the join and lands nowhere (#2303).
          const text = e.clipboardData.getData('text/plain').replace(/[\r\n]+/g, ' ')
          document.execCommand('insertText', false, text)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            stemRef.current?.blur()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            settled.current = true
            restore()
            stemRef.current?.blur()
            settled.current = false
          }
        }}
        onBlur={commit}
      >
        {stem}
      </span>
      {ext !== '' && <span className="hoist-title-ext">{ext}</span>}
    </div>
  )
}

/** What shows under a file node's title: its figure (an image, a PDF, audio or video), or its file's chip. */
export function FileNodeBody({ blockId, path, label }: { blockId: string; path: string; label: string }) {
  const image = hasFigure(path)
  const [width, setWidth] = useState<number | null | undefined>(undefined)
  const [lightbox, setLightbox] = useState<Point | null>(null)
  useEffect(() => {
    if (!image) return
    let cancelled = false
    localDataService
      .getAssetWidth(blockId, path)
      .then((w) => { if (!cancelled) setWidth(w) })
      .catch(() => { if (!cancelled) setWidth(null) })
    return () => { cancelled = true }
  }, [image, blockId, path])

  if (!image) {
    return (
      <div className="file-node-body">
        <button type="button" className="file-chip" onClick={() => void localDataService.openAsset(path)}>
          <span className="file-chip-label">{label}</span>
        </button>
      </div>
    )
  }
  // The figure opens once its width is known, as a row's does.
  if (width === undefined) return null
  return (
    <div className="file-node-body">
      <AttachmentFigure
        key={path}
        blockId={blockId}
        path={path}
        label={label}
        initialWidth={width}
        onFullScreen={(from) => { setLightbox(from) }}
        onWidthSaved={(_, w) => { setWidth(w) }}
      />
      {lightbox !== null && <AttachmentLightbox path={path} label={label} hostId={blockId} from={lightbox} onClose={() => { setLightbox(null) }} />}
    </div>
  )
}

