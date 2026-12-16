import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { DAYS_BLOCK_ID, type BlockWithPlacement } from '@aleph/shared'
import { useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { dropDrawnTemplate, drawnEntry, drawnQueries, takeDrawnTemplate, withDrawnRows } from '../lib/drawn-rows.js'
import { historyScope } from '../lib/history-scope.js'
import { withTagSlots } from '../lib/tag-slots.js'
import { useWorkspaceSetting } from '../lib/workspace-settings.js'
import { bridgeNotify } from '../services/data-version-bridge.js'
import { makeDrawn } from '../services/drawn-edits.js'
import { localDataService } from '../services/local-data-service.js'

// The Template rows a day draws from no block, read and kept current
// (backlog #1586, docs/plans/calendar-tags.md, part 3). A day whose level
// has a tag reads which rows it draws (`get_drawn_template`), again whenever
// a change set names what the answer was read from; with no tag on the
// days' level, a day asks nothing. Its rows, and the rows under them, take
// the drawn rows from the context, each list its own (`withDrawnRows`).

const NONE: readonly BlockWithPlacement[] = []
const NO_ROWS: BlockWithPlacement[] = []
const NO_IDS: readonly string[] = []

/** The rows the day above draws, at any depth: each list under it takes its own. */
const DrawnRowsContext = createContext<readonly BlockWithPlacement[]>(NONE)

export const DrawnRowsProvider = DrawnRowsContext.Provider

/**
 * The day a page stands in, from the chain above its block and the block
 * itself: the block three places under the Calendar. Null on a page outside
 * a day.
 */
function dayOfPage(hoistStack: readonly string[], hoistedBlockId: string): string | null {
  const at = hoistStack.indexOf(DAYS_BLOCK_ID)
  if (at === -1) return null
  return [...hoistStack, hoistedBlockId][at + 3] ?? null
}

// How many rows on screen draw each day: its rows are forgotten when the last goes.
const drawing = new Map<string, number>()

/** The rows `dayId` draws, under the ids the window keeps for them; none for null, and while the days' level has no tag. */
export function useDrawnTemplate(dayId: string | null): readonly BlockWithPlacement[] {
  const tagged = useWorkspaceSetting('calendarTags').day !== null
  const id = tagged && historyScope() === null ? dayId : null
  const topic = id === null ? null : `drawn:${id}`
  const [read, setRead] = useState<{ id: string; rows: readonly BlockWithPlacement[]; blocks: readonly string[]; lists: readonly string[] } | null>(null)
  const current = read !== null && read.id === id ? read : null
  // Before the first answer, and for a day that draws nothing: the day itself, whose tags decide it.
  const ownIds = useMemo(() => (id === null ? NO_IDS : [id]), [id])
  useShowBlocks(topic, current?.blocks ?? ownIds, current?.lists ?? ownIds)
  const version = useTopicVersion(topic ?? IDLE_TOPIC)
  useEffect(() => {
    if (id === null) return
    let live = true
    void localDataService.getDrawnTemplate(id).then((template) => {
      if (!live) return
      const before = drawnQueries(id)
      const rows = takeDrawnTemplate(id, template)
      // A drawn search whose Template search changed its query reads it again (part 4).
      const asked = [...drawnQueries(id)].filter(([row, query]) => before.has(row) && before.get(row) !== query).map(([row]) => `search:${row}`)
      if (asked.length > 0) bridgeNotify(asked)
      setRead({ id, rows, blocks: template?.reads.blocks ?? [id], lists: template?.reads.lists ?? [id] })
    })
    return () => {
      live = false
    }
  }, [id, version])
  useEffect(() => {
    if (id === null) return
    drawing.set(id, (drawing.get(id) ?? 0) + 1)
    return () => {
      const left = (drawing.get(id) ?? 1) - 1
      if (left > 0) drawing.set(id, left)
      else {
        drawing.delete(id)
        dropDrawnTemplate(id)
      }
    }
  }, [id])
  return current?.rows ?? NONE
}

/** A page, as `usePageDrawnRows` reads it: its block, the chain above it, and how its list is held. */
interface DrawingPage {
  id: string
  hoistStack: readonly string[]
  isSearchKind: boolean
  onTagPage: boolean
  /** A long list held in part: its drawn rows go above its window. */
  partial: boolean
  loading: boolean
}

/**
 * A page's stored rows with those it draws from no block. A tag's page ends
 * its rows in its Template, drawn while it has none
 * (docs/plans/tag-page-config-only.md). A day's page, or a page inside a
 * day, shows the Template rows the day draws (docs/plans/calendar-tags.md,
 * part 3), each where its copy would stand; a long list held in part gets
 * them in `above`, drawn over its window.
 */
export function usePageDrawnRows(
  page: DrawingPage,
  stored: BlockWithPlacement[],
): { drawn: readonly BlockWithPlacement[]; above: BlockWithPlacement[]; items: BlockWithPlacement[] } {
  const { id, onTagPage, partial, loading } = page
  const drawn = useDrawnTemplate(page.isSearchKind || onTagPage ? null : dayOfPage(page.hoistStack, id))
  const above = useMemo(() => (partial && !loading ? withDrawnRows(id, NO_ROWS, drawn) : NO_ROWS), [partial, loading, id, drawn])
  const items = useMemo(
    () => (loading ? stored : onTagPage ? withTagSlots(id, stored) : partial ? stored : withDrawnRows(id, stored, drawn)),
    [loading, onTagPage, partial, id, stored, drawn],
  )
  return { drawn, above, items }
}

/** The rows the day above draws, at any depth. */
export function useDrawnRowsAbove(): readonly BlockWithPlacement[] {
  return useContext(DrawnRowsContext)
}

/** Notified by nothing: a day drawing nothing listens to nothing. */
const IDLE_TOPIC = 'drawn-idle'

/**
 * `open` run for a row's page. A page shows a block, so a drawn row's copy
 * is made first, with the rows above it, as an undo step.
 */
export function openingRow(blockId: string, open: () => void): void {
  if (drawnEntry(blockId) === undefined) {
    open()
    return
  }
  makeDrawn([blockId]).then(open, (err: unknown) => {
    console.warn(`[drawn] the copy of ${blockId} was refused, and its page stays closed`, err)
  })
}

/** A drawn row's copy made ahead of a save its row sends by itself; at once for any other row. */
export function madeBeforeSave(blockId: string): Promise<void> {
  return drawnEntry(blockId) === undefined ? Promise.resolve() : makeDrawn([blockId])
}
