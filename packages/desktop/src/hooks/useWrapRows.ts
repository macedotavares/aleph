import { useCallback } from 'react'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  generateNKeysBetween,
  present,
  type BlockWithPlacement,
} from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import type { PlacedRow } from '../contexts/SelectionContext.js'
import { historyStore, recordDeleteRendering, recordMovePlacement } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { createRowAt, keysAt } from '../lib/new-row.js'
import { ringRowBell } from '../lib/row-bell.js'

/**
 * The lists no row is made in by hand: the anchors' own, and the Calendar's,
 * whose years, months and days Aleph makes. A row made there would stand
 * beside them (the paste's closed parents, `paste-rows.ts`).
 */
const CLOSED = new Set<string>([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID])

/**
 * Put under a new row (backlog #143) and Unwrap (backlog #150), each one
 * undoable step, made of the moves Tab and Shift+Tab record and the Delete a
 * row's menu records.
 */
function useWrapRows(): {
  /** The rows, of one list, under a new empty row made where the first stood; that row, or null when refused. */
  wrap: (rows: readonly PlacedRow[]) => Promise<BlockWithPlacement | null>
  /** The row's own rows lifted into its place, in their order, and the row deleted; false when refused. */
  unwrap: (row: PlacedRow) => Promise<boolean>
} {
  const { bump } = useDataVersion()

  const wrap = useCallback(
    async (rows: readonly PlacedRow[]): Promise<BlockWithPlacement | null> => {
      const parentId = rows[0]?.parentId
      if (parentId === undefined || CLOSED.has(parentId) || rows.some((r) => r.parentId !== parentId)) return null
      const siblings = await localDataService.getChildren(parentId)
      const wanted = new Set(rows.map((r) => r.placementId))
      const taken = siblings.filter((s) => wanted.has(s.placement.id))
      const first = taken[0]
      if (first === undefined || taken.length !== wanted.size) return null
      const made = await historyStore.batch('wrap-rows', async () => {
        const row = await createRowAt(parentId, { before: first.placement })
        const keys = generateNKeysBetween(null, null, taken.length)
        for (const [i, r] of taken.entries()) {
          await recordMovePlacement(r.placement.id, parentId, r.placement.position, row.block.id, present(keys[i]))
        }
        return row
      })
      bump([`children:${parentId}`, `children:${made.block.id}`])
      return made
    },
    [bump],
  )

  const unwrap = useCallback(
    async (row: PlacedRow): Promise<boolean> => {
      if (CLOSED.has(row.parentId)) return false
      const [siblings, own] = await Promise.all([localDataService.getChildren(row.parentId), localDataService.getChildren(row.blockId)])
      const self = siblings.find((s) => s.placement.id === row.placementId)
      if (self === undefined || own.length === 0) return false
      const keys = await keysAt(row.parentId, { after: row.placementId }, own.length)
      await historyStore.batch(
        'unwrap-row',
        async () => {
          for (const [i, r] of own.entries()) {
            await recordMovePlacement(r.placement.id, row.blockId, r.placement.position, row.parentId, present(keys[i]))
          }
          await recordDeleteRendering(row.placementId, row.blockId, row.parentId, self.placement.position)
        },
        row.blockId,
      )
      bump([`children:${row.parentId}`, `children:${row.blockId}`])
      return true
    },
    [bump],
  )

  return { wrap, unwrap }
}

/** What a rendering of a block knows for its menu's Put under a new row and Unwrap. */
interface WrapEntriesArgs {
  /** The rendering's place; null where its menu offers neither, which is where it offers no Duplicate. */
  row: PlacedRow | null
  /** The selection's rows, when the menu was opened on a row of a multi-selection; null otherwise. */
  selection: (() => readonly PlacedRow[]) | null
  /** The block has rows of its own. */
  hasRows: boolean
  /** The places an edit reaches (`RowFacts.places`). */
  places: number
  /** It has a place that count leaves out (`BlockWithPlacement.placedUnseen`): Unwrap, which deletes the row, judges by every place. */
  placedUnseen: boolean
  /** How many tags the block carries. */
  tags: number
  /** Where a refused gesture rings (`ringRowBell`). */
  bellFrom: () => Element | null
  /** After the wrap, with the row it made; absent, the menu offers no Put under a new row (a page's title, backlog #1577). */
  onWrapped?: ((made: BlockWithPlacement) => void) | undefined
  /** After the unwrap: the block is gone. */
  onUnwrapped?: (() => void) | undefined
}

/**
 * Put under a new row and Unwrap as a block's menu offers them, on every
 * rendering that has the menu: a row and a page's title (rule §10, the
 * title's menu is the row's menu). Undefined leaves the entry out. Unwrap
 * is offered on a block with rows of its own, in one place, with no tag: a
 * clone's rows are every place's, and a tag's Template rows are the tag's.
 */
export function useWrapEntries({ row, selection, hasRows, places, placedUnseen, tags, bellFrom, onWrapped, onUnwrapped }: WrapEntriesArgs): {
  onWrap: (() => void) | undefined
  onUnwrap: (() => void) | undefined
} {
  const { wrap, unwrap } = useWrapRows()
  if (row === null) return { onWrap: undefined, onUnwrap: undefined }
  const onWrap =
    onWrapped === undefined
      ? undefined
      : () => {
          void wrap(selection !== null ? selection() : [row]).then((made) => {
            if (made === null) ringRowBell(bellFrom())
            else onWrapped(made)
          })
        }
  const unwraps = selection === null && hasRows && places <= 1 && !placedUnseen && tags === 0
  const onUnwrap = unwraps
    ? () => {
        void unwrap(row).then((done) => {
          if (!done) ringRowBell(bellFrom())
          else onUnwrapped?.()
        })
      }
    : undefined
  return { onWrap, onUnwrap }
}
