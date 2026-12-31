import { useContext, useEffect } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { caretLandedIn } from '../lib/child-tags.js'

// What the caret's row may need next (P4, docs/plans/p4-instant-row-move.md,
// §7). The moment the caret lands in a row, what a row made beside it or
// under it takes is read (`lib/child-tags.ts`), so that an Enter pressed
// straight after the click that placed the caret makes its row at the key
// (backlog #2349). The read is one small call, made once for each block,
// since the cache keeps every answer until a change forgets it. When the
// caret settles in the row, the rows of a closed row above it, which Tab
// opens, and of its own, which Shift+Enter, or Enter then Tab, opens, are
// read ahead too: those gestures then paint at the key as well, where a
// closed row's rows would otherwise come a round trip after it.

/** After the caret's last move into a row: one read of the lists a pause, short enough for Enter then Tab. */
const SETTLE_MS = 60

/** Read ahead around the caret's row as it lands there and once it settles. Mounted once, by the app. */
export function useReadAhead(): void {
  const { readAheadAround } = useContext(DataVersionContext)
  useEffect(() => {
    let timer = 0
    const onFocus = (e: FocusEvent) => {
      const row = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-placement-id]') : null
      const placementId = row?.dataset.placementId
      const parentKey = row?.dataset.parentBlockId
      const blockId = row?.dataset.rowBlockId
      if (placementId === undefined || parentKey === undefined) return
      // What a row made beside it or under it takes, for Enter, a paste and
      // a Duplicate at the key, kept as the caret's row for the reread a tag
      // change makes. It is read at once, because an Enter can come within a
      // frame or two of the click.
      caretLandedIn(blockId === undefined ? [parentKey] : [parentKey, blockId])
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        readAheadAround(parentKey, placementId)
      }, SETTLE_MS)
    }
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('focusin', onFocus)
      window.clearTimeout(timer)
    }
  }, [readAheadAround])
}
