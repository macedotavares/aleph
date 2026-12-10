import { useEffect } from 'react'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { catalogAction } from '../../lib/action-catalog.js'
import { eventMatches } from '../../lib/keymap.js'
import type { KnownRow, RowsModel } from '../../lib/visible-rows.js'

/** How often the last row is read again after a reveal: a row the window left out shows what is under it once it mounts. */
const SETTLE_TRIES = 4
const SETTLE_MS = 120

/** The page's own rows, in order: none of a References section, a properties table or a table's key cell. */
function pageRows(rows: RowsModel): KnownRow[] {
  return rows.known().filter((r) => !r.hidden && !r.inReferences && !r.inProperties && r.blockId !== null)
}

/** This outline takes the keys: focus is in it, or nowhere and it is the main view's page. */
function ownsKeys(container: HTMLElement): boolean {
  const active = document.activeElement
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return false
  if (active !== null && active !== document.body) return container.contains(active)
  return container.closest('.app-main:not(.app-main--side)') !== null
}

/**
 * Cmd+Home and Cmd+End (#151): the caret to the page's first row, at its
 * start, or its last, at its end, from a row's editor or with nothing
 * focused. The last row is the last one the page shows, under an open row
 * too; on a long page the window brings it in and the caret follows it down
 * as what is under it mounts. The keys are the catalogue's, so keys given
 * them in Settings press these (`useCustomShortcuts`).
 */
export function usePageEnds(containerRef: React.RefObject<HTMLElement | null>): void {
  const { rows, requestFocus } = useOutlinerContext()
  useEffect(() => {
    const firstKeys = catalogAction('go.first-row')?.keys ?? 'Mod+Home'
    const lastKeys = catalogAction('go.last-row')?.keys ?? 'Mod+End'
    let settle: ReturnType<typeof setTimeout> | null = null
    const toLast = (tries: number, was: string | null) => {
      const id = pageRows(rows).at(-1)?.blockId ?? null
      if (id === null || id === was) return
      requestFocus(id)
      if (tries > 0)
        settle = setTimeout(() => {
          toLast(tries - 1, id)
        }, SETTLE_MS)
    }
    const onKey = (e: KeyboardEvent) => {
      const first = eventMatches(firstKeys, e)
      if (!first && !eventMatches(lastKeys, e)) return
      const container = containerRef.current
      if (container === null || !ownsKeys(container)) return
      const own = pageRows(rows)
      const firstId = own[0]?.blockId ?? null
      if (firstId === null) return
      e.preventDefault()
      e.stopPropagation()
      if (settle !== null) clearTimeout(settle)
      if (first) requestFocus(firstId, 0)
      else toLast(SETTLE_TRIES, null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (settle !== null) clearTimeout(settle)
    }
  }, [containerRef, rows, requestFocus])
}
