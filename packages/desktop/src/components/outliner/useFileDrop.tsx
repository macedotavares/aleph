import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatOrgFileLink, generateKeyBetween, hasFigure } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { saveFilesAsAssets } from '../../lib/attachments.js'
import { appendFileChip } from '../../lib/editor-dom.js'
import { useDataVersion } from '../../contexts/DataVersion.js'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { useCoverActions } from '../../hooks/useCoverActions.js'

// Files dragged from the OS onto the outline (A2 follow-up, 2026-10-02,
// docs/plans/attachments.md). One geometric controller on the canvas, the
// way row drag-and-drop has one, deciding per pointer position:
//
//   - the middle of a row       → that row is the target, highlighted with
//                                 the drop-on box row DnD uses; the drop
//                                 appends each file's chip to its text;
//   - a row's top or bottom edge → the gap, drawn with row DnD's accent
//                                 rule; the drop makes one new sibling row
//                                 per file, there;
//   - empty space and the + row → the rule under the last row; the drop
//                                 adds one row per file at the bottom;
//   - a page's title or cover   → the cover's band, or the title where
//                                 none is, takes the drop-on box; the drop's
//                                 first picture becomes the page's cover
//                                 (docs/plans/page-icons-and-covers.md).
//
// Row reordering is mouse-event based, so the two drags never meet: only a
// drag carrying Files engages this. A property-value row is a plain row
// target, whole — a value is one entry in a field, so the gap bands mean
// nothing there — and only while its cell is an editor (a date or boolean
// cell has none to append to).

// Outside this band of a row's height, top and bottom, the pointer means
// the gap beside it. File drops favour the row, which is the common
// intent.
const GAP_BAND = 0.25

type DropTarget =
  | {
      kind: 'row'
      blockId: string
      parentBlockId: string
      row: HTMLElement
      box: { left: number; top: number; width: number; height: number }
    }
  | {
      kind: 'gap'
      parentBlockId: string
      placementId: string
      side: 'before' | 'after'
      indicator: { left: number; y: number; width: number }
    }
  | { kind: 'end'; indicator: { left: number; y: number; width: number } }
  // An add-row that makes entries of files itself (`AddBlockRow` with
  // `onAttachFiles`): an empty field's +, the outline's +. The drop hands
  // the saved files to the row through an `aleph:attach-files` event.
  | { kind: 'attach'; row: HTMLElement; box: { left: number; top: number; width: number; height: number } }
  // A page's title or its cover's band (`data-cover-drop`, its node's id).
  | { kind: 'cover'; blockId: string; box: { left: number; top: number; width: number; height: number } }

/** The row's content editor, when it is visible — a typed cell (a date, a
 *  boolean) keeps a hidden one that nothing should append to. */
function visibleEditor(row: HTMLElement): HTMLElement | null {
  const editor = row.querySelector<HTMLElement>('.block-editor-input')
  return editor && editor.offsetParent !== null ? editor : null
}

function rowTarget(row: HTMLElement, clientY: number): DropTarget | null {
  const blockId = row.getAttribute('data-row-block-id')
  const parentBlockId = row.getAttribute('data-parent-block-id')
  const placementId = row.getAttribute('data-placement-id')
  if (!blockId) return null
  const rect = row.getBoundingClientRect()
  const box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  if (row.getAttribute('data-property-value-id')) {
    if (visibleEditor(row) === null) return null
    return { kind: 'row', blockId, parentBlockId: parentBlockId ?? '', row, box }
  }
  if (!parentBlockId) return null
  const rel = (clientY - rect.top) / Math.max(1, rect.height)
  const indicator = {
    left: rect.left + 24,
    y: rel < GAP_BAND ? rect.top - 1 : rect.bottom - 1,
    width: Math.max(120, rect.width - 48),
  }
  if ((rel < GAP_BAND || rel > 1 - GAP_BAND) && placementId) {
    return { kind: 'gap', parentBlockId, placementId, side: rel < GAP_BAND ? 'before' : 'after', indicator }
  }
  return { kind: 'row', blockId, parentBlockId, row, box }
}

/** A page's title or cover under the pointer: the band shows the drop, or the title where the page has none. */
function coverTarget(el: Element | null, container: HTMLElement): DropTarget | null {
  const place = el?.closest<HTMLElement>('[data-cover-drop]') ?? null
  const blockId = place?.getAttribute('data-cover-drop') ?? null
  if (place === null || blockId === null) return null
  const band = container.querySelector<HTMLElement>(`.page-cover[data-cover-drop="${CSS.escape(blockId)}"]`)
  const rect = (band ?? place).getBoundingClientRect()
  return { kind: 'cover', blockId, box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } }
}

/** The rule under the outline's last row — the bottom-insert target. */
function endTarget(container: HTMLElement): DropTarget {
  const rows = container.querySelectorAll<HTMLElement>('.outline-item-row:not(.outline-item-add-row)')
  const last = rows[rows.length - 1]
  const rect = (last ?? container).getBoundingClientRect()
  return {
    kind: 'end',
    indicator: {
      left: rect.left + 24,
      y: last ? rect.bottom - 1 : rect.top + 8,
      width: Math.max(120, rect.width - 48),
    },
  }
}

export function useFileDrop({
  containerRef,
  hoistedBlockId,
}: {
  containerRef: React.RefObject<HTMLDivElement>
  hoistedBlockId: string | null
}): DropTarget | null {
  const [target, setTarget] = useState<DropTarget | null>(null)
  const targetRef = useRef<DropTarget | null>(null)
  const { bump } = useDataVersion()
  const { ensureExpanded } = useCollapseContext()
  const cover = useCoverActions()
  const hoistRef = useRef(hoistedBlockId)
  hoistRef.current = hoistedBlockId

  const set = useCallback((next: DropTarget | null) => {
    targetRef.current = next
    setTarget(next)
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resolve = (e: DragEvent): DropTarget | null => {
      const el = e.target instanceof Element ? e.target : null
      const onCover = coverTarget(el, container)
      if (onCover !== null) return onCover
      const row = el?.closest<HTMLElement>('.outline-item-row') ?? null
      if (row && !row.classList.contains('outline-item-add-row')) {
        const t = rowTarget(row, e.clientY)
        if (t) return t
      }
      if (row?.getAttribute('data-attach-files') === 'true') {
        const rect = row.getBoundingClientRect()
        return { kind: 'attach', row, box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } }
      }
      return hoistRef.current !== null ? endTarget(container) : null
    }

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return
      const next = resolve(e)
      if (next === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      set(next)
    }

    const onDragLeave = (e: DragEvent) => {
      // Only a leave that exits the container clears; moving between rows
      // fires leave/enter pairs inside it.
      if (e.relatedTarget instanceof Node && container.contains(e.relatedTarget)) return
      set(null)
    }

    const onDrop = (e: DragEvent) => {
      const t = targetRef.current
      set(null)
      if (!t || !e.dataTransfer) return
      const files = Array.from(e.dataTransfer.files)
      if (files.length === 0) return
      e.preventDefault()
      if (t.kind === 'cover') {
        void cover.drop(t.blockId, files)
        return
      }

      void (async () => {
        const saved = await saveFilesAsAssets(files)
        if (saved.length === 0) return
        const links = saved.map(f => formatOrgFileLink(f.relPath, f.fileName))

        if (t.kind === 'attach') {
          t.row.dispatchEvent(new CustomEvent('aleph:attach-files', { detail: saved }))
          return
        }

        if (t.kind === 'row') {
          // Append at the end of the row's content, as pills — through the
          // editor's own DOM, which is the row's authority while mounted:
          // the dispatched input runs the editor's ordinary save path, so
          // undo and the flush both see one edit.
          const editor = visibleEditor(t.row)
          if (editor) {
            for (const f of saved) appendFileChip(editor, f.relPath, f.fileName)
            editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
            return
          }
          // A value row appends through its editor alone; its own write
          // path is the cell's, never a block update from here.
          if (t.row.getAttribute('data-property-value-id')) return
          // No editor mounted (a pill at rest): write through the service.
          const block = await localDataService.getBlock(t.blockId)
          const base = block.content.trim()
          await localDataService.updateBlock(t.blockId, base === '' ? links.join(' ') : `${base} ${links.join(' ')}`, null)
          bump()
          return
        }

        // A new row per file: in the gap beside the target row, or at the
        // outline's bottom.
        let parentId: string
        let lower: string | null = null // position bound below the insert
        let upper: string | null // position bound above the insert
        if (t.kind === 'gap') {
          parentId = t.parentBlockId
          const siblings = await localDataService.getChildren(parentId)
          const idx = siblings.findIndex(c => c.placement?.id === t.placementId)
          if (idx < 0) return
          if (t.side === 'before') {
            upper = siblings[idx - 1]?.placement?.position ?? null
            lower = siblings[idx]?.placement?.position ?? null
          } else {
            upper = siblings[idx]?.placement?.position ?? null
            lower = siblings[idx + 1]?.placement?.position ?? null
          }
        } else {
          if (hoistRef.current === null) return
          parentId = hoistRef.current
          const siblings = await localDataService.getChildren(parentId)
          upper = siblings[siblings.length - 1]?.placement?.position ?? null
        }
        let prev = upper
        for (const [i, link] of links.entries()) {
          const key = generateKeyBetween(prev, lower)
          const made = await localDataService.createBlock(link, null, parentId, key)
          // Its figure opens as it lands (review, 2026-10-09).
          const file = saved[i]
          if (file !== undefined && hasFigure(file.relPath)) ensureExpanded(`figure:${made.placement.id}:${file.relPath}`)
          prev = key
        }
        bump()
      })()
    }

    container.addEventListener('dragover', onDragOver)
    container.addEventListener('dragleave', onDragLeave)
    container.addEventListener('drop', onDrop)
    return () => {
      container.removeEventListener('dragover', onDragOver)
      container.removeEventListener('dragleave', onDragLeave)
      container.removeEventListener('drop', onDrop)
    }
  }, [containerRef, set, bump, ensureExpanded, cover])

  return target
}

// The visuals ride row DnD's classes, so the two drags read as one system:
// the accent rule between rows, the drop-on box around a target row.
export function FileDropOverlay({ target }: { target: DropTarget | null }) {
  if (target === null) return null
  return createPortal(
    target.kind === 'row' || target.kind === 'attach' || target.kind === 'cover' ? (
      <div
        className="outliner-dnd-drop-on"
        style={{
          transform: `translate(${target.box.left}px, ${target.box.top}px)`,
          width: target.box.width,
          height: target.box.height,
        }}
      />
    ) : (
      <div
        className="outliner-dnd-indicator"
        style={{
          transform: `translate(${target.indicator.left}px, ${target.indicator.y}px)`,
          width: target.indicator.width,
        }}
      />
    ),
    document.body,
  )
}
