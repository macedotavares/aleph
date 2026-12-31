// The continuous calendar's read ahead (VZ2, docs/plans/virtualization.md):
// the days a few past the ones mounted have what they show read before they
// mount, so a day shows at its full height from its first frame. A day
// mounted at its name alone, then grew as its rows, fields and References
// arrived, and one growing while it spanned the top of the view moved the
// view (your recording, 2026-10-16). Each read is primed for the day's
// mount, which takes it while it is fresh, and is dropped if what it read
// changed meanwhile.
//
// Left out: images and PDF pages, which measure once decoded, link
// previews, and a search node's results.

import { useCallback, useRef } from 'react'
import { LIST_FIRST_WINDOW, PROPERTIES_BLOCK_ID, type BlockProperty, type CalendarDay, present } from '@aleph/shared'
import { childrenTopic, useDataVersion, useVersionReader } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { heldOf } from '../lib/held-list.js'
import { listsOf, pathUnder, type ListPath } from '../lib/list-path.js'
import { preloadBlock } from './useBlock.js'
import { preloadBlockProperties } from './useBlockProperties.js'
import { preloadBlockReferences } from './useBlockReferences.js'

/** How many levels of rows under a day are read: each row reads its own list as it mounts, open or not. */
const DEPTH = 4

/** The most rows one read takes in, for days of long outlines. */
const ROWS_CAP = 400

/**
 * A day read this long ago is read again, before its primes lapse (30 s):
 * what an edit moves is dropped at once, and this catches what moves
 * without one, a clone's text edited elsewhere.
 */
const FRESH_MS = 20_000

/**
 * Read these days ahead of their mount. One read runs at a time, and a
 * request made meanwhile waits for it, the newest taking the place of any
 * older: flung through months, the list reads the days where it stops.
 * `unmounted` names the days that left the mounted ones since the last
 * request: their mount spent what was read for them, so they are read again.
 */
export function useDayPreload(): (days: readonly CalendarDay[], unmounted: readonly string[]) => void {
  const { primeChildren } = useDataVersion()
  const versionOf = useVersionReader()
  const readAt = useRef(new Map<string, number>())
  const running = useRef(false)
  const waiting = useRef<readonly CalendarDay[] | null>(null)

  const read = useCallback(async (days: readonly CalendarDay[]) => {
    const now = performance.now()
    for (const [id, at] of readAt.current) if (now - at > FRESH_MS) readAt.current.delete(id)
    const due = days.filter((d) => !readAt.current.has(d.blockId))
    if (due.length === 0) return
    for (const d of due) readAt.current.set(d.blockId, now)

    const side: Array<Promise<void>> = []
    // A row's fields, and what their table waits for: each value's block,
    // and the definitions its names come from.
    const fields: Array<Promise<void>> = []
    let hasFields = false as boolean
    const readFields = (blockId: string) => {
      fields.push(preloadBlockProperties(blockId, versionOf).then((properties: BlockProperty[]) => {
        if (properties.length > 0) hasFields = true
        for (const p of properties) {
          for (const v of p.values) if (v.refBlockId !== null) side.push(preloadBlock(v.refBlockId, versionOf))
        }
      }))
    }
    for (const d of due) {
      side.push(preloadBlockReferences(d.blockId, d.monthId, versionOf))
      readFields(d.blockId)
    }
    // The months' lists hold the days' own rows; then the rows under each
    // day, a level at a time. Each list is read as its mount reads it: its
    // first window, at its place on screen (`pathUnder`), a month's days at
    // none. So a day or a row with its own filter mounts on the rows the
    // filter keeps (#1828).
    const dayIds = new Set(due.map((d) => d.blockId))
    let parents: Array<{ id: string; path: ListPath }> = [
      ...[...new Set(due.map((d) => d.monthId))].map((id) => ({ id, path: '' })),
      ...[...dayIds].map((id) => ({ id, path: id })),
    ]
    let taken = 0
    for (let depth = 0; depth <= DEPTH && parents.length > 0; depth++) {
      const at = parents.map((p) => versionOf(childrenTopic(p.id)))
      const windows = await localDataService.readChildrenWindows(
        parents.map(({ id, path }) => ({ parentId: id, at: { index: 0 }, count: LIST_FIRST_WINDOW, ...(path === '' ? {} : { within: [listsOf(path)] }) })),
      )
      const below: Array<{ id: string; path: ListPath }> = []
      parents.forEach((parent, i) => {
        const window = windows[i]
        if (window === undefined) return
        primeChildren(parent.id, heldOf(window), { shared: true, readAt: present(at[i]) })
        // A month's rows are its days, read as days.
        if (depth === 0 && !dayIds.has(parent.id)) return
        for (const row of window.rows) {
          if (taken >= ROWS_CAP) return
          taken += 1
          below.push({ id: row.block.id, path: pathUnder(parent.path, row) })
          readFields(row.block.id)
        }
      })
      parents = below
    }
    await Promise.allSettled(fields)
    if (hasFields) {
      const at = versionOf(childrenTopic(PROPERTIES_BLOCK_ID))
      const [definitions] = await localDataService.getChildrenOf([PROPERTIES_BLOCK_ID])
      primeChildren(PROPERTIES_BLOCK_ID, definitions ?? [], { shared: true, readAt: at })
    }
    await Promise.allSettled(side)
  }, [primeChildren, versionOf])

  const request = useCallback((days: readonly CalendarDay[], unmounted: readonly string[]) => {
    for (const id of unmounted) readAt.current.delete(id)
    if (running.current) {
      waiting.current = days
      return
    }
    running.current = true
    read(days)
      .catch(() => {
        // why: a read ahead that fails leaves each day to read for itself.
      })
      .finally(() => {
        running.current = false
        const next = waiting.current
        waiting.current = null
        if (next !== null) request(next, [])
      })
  }, [read])

  return request
}
