// Rows on the clipboard, landed (docs/plans/rows-on-the-clipboard.md): a
// paste or a Duplicate as one undo step, its rows open or closed as they
// were where they were copied, and the lists it touched in one commit.
// The row's editor and the selection both go through here; where the caret
// or the selection goes after is theirs.
//
// From a row of the outline (`atKey`), plain rows paint at the key (P4,
// docs/plans/p4-instant-row-move.md): the window builds them
// (`lib/plain-paste.ts`), lands them in the lists it shows, and sends them
// as one edit. Anything else goes the main process's way, as before.

import { useCallback, useRef } from 'react'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  rowsEdit,
  listKey,
  type BlockWithPlacement,
  newBlockId,
  type ClipboardSourceRow,
  type CreateOp,
  type PasteRowsRequest,
  type PasteSlot,
  type PasteTarget,
  type PastedNode,
  type PastedRows,
  type RowsClipboardPayload,
} from '@aleph/shared'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/history-store.js'
import { editAtKey } from '../services/outline-edit.js'
import { madeUnderKnown } from '../lib/child-tags.js'
import { copiedNode, pastedNodes } from '../lib/plain-paste.js'

/** Parents whose rows are the app's: no paste writes under them (`paste-rows.ts`). */
const CLOSED_PARENTS = new Set<string>([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID])

function readPayload(json: string | null): RowsClipboardPayload | null {
  if (json === null) return null
  try {
    return JSON.parse(json) as RowsClipboardPayload
  } catch {
    return null
  }
}

/**
 * A row with no rows, no tags and one place, whose text the editor found
 * gone (a paste onto it, `replace`): what the paste takes the place of.
 */
function isEmptyRow(row: BlockWithPlacement): boolean {
  return (
    (row.block.kind ?? null) === null &&
    row.block.view === undefined &&
    (row.facts?.children ?? 1) === 0 &&
    row.placementCount === 1 &&
    (row.tags?.length ?? 0) === 0
  )
}

/** A frame, after which a landing made in it has rendered. */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

export function useRowsClipboard() {
  const { bump, shownList, heldList, hiddenIn, rowWhere } = useDataVersion()
  const outlinerCtx = useOutlinerContext()
  const collapse = useCollapseContext()
  const collapseRef = useRef(collapse)
  collapseRef.current = collapse
  const outlinerCtxRef = useRef(outlinerCtx)
  outlinerCtxRef.current = outlinerCtx

  /** Each copied heading's open or closed state here, for the payload. */
  const collapsedOf = useCallback(
    (placements: Array<string | null>): boolean[] =>
      placements.map((p) => p !== null && collapseRef.current.isCollapsed(p)),
    [],
  )

  /**
   * One step, blur held off so no row the paste passes through cleans
   * itself up halfway; then the rows' open state, then one bump.
   * Null when the main process refused it (the caller rings the bell).
   */
  const land = useCallback(
    async (
      label: string,
      call: () => Promise<PastedRows>,
      openState: (result: PastedRows) => boolean[],
    ): Promise<PastedRows | null> => {
      let result: PastedRows | null = null
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        try {
          result = await historyStore.batch(label, call, null)
        } catch (err) {
          console.warn('[clipboard] refused:', err)
          result = null
        }
        if (result === null) return
        const closed = openState(result)
        const updates = result.headingPlacements.flatMap((key, i) =>
          key === null ? [] : [{ key, collapsed: closed[i] ?? false }],
        )
        if (updates.length > 0) collapseRef.current.setManyCollapsed(updates)
        bump()
      })
      return result
    },
    [bump],
  )

  /**
   * Where rows land, from the lists on screen: a gap in a list shown in your
   * order, under a parent that takes rows, with what its tags give a row
   * made there, as read ahead. Null when the main process places them.
   */
  const slotOf = useCallback(
    (target: PasteTarget): PasteSlot | null => {
      let slot: PasteSlot
      let list: readonly BlockWithPlacement[] | undefined
      if (target.kind === 'end') {
        list = shownList(target.parentId)
        // An empty page shows nothing of a view it may have.
        if (list === undefined || list.length === 0) return null
        slot = { parentId: target.parentId, lower: list[list.length - 1]?.placement.position ?? null, upper: null, replace: null }
      } else {
        const found = rowWhere(target.placementId)
        const parentId = found?.row.placement.parentId ?? null
        if (found === undefined || parentId === null) return null
        list = found.list
        const at = list.indexOf(found.row)
        const next = list[at + 1]?.placement.position ?? null
        slot =
          target.kind === 'before'
            ? { parentId, lower: list[at - 1]?.placement.position ?? null, upper: found.row.placement.position, replace: null }
            : { parentId, lower: found.row.placement.position, upper: next, replace: target.kind === 'replace' && isEmptyRow(found.row) ? found.row : null }
      }
      // A list a view orders places rows by values the window doesn't hold.
      if (CLOSED_PARENTS.has(slot.parentId) || list.some((r) => r.view !== undefined)) return null
      // A row made there takes what its parent's tags give, read ahead
      // (`lib/child-tags.ts`); before the read, the main process's way.
      const under = madeUnderKnown(slot.parentId)
      if (under === undefined) return null
      return under === null ? slot : { ...slot, under }
    },
    [shownList, rowWhere],
  )

  /**
   * Plain rows made at the key: landed with the open state each takes
   * (`closed`, in the order made), and sent as one edit and one step. Null
   * when the window can't land them.
   */
  const makeAtKey = useCallback(
    async (label: string, slot: PasteSlot, nodes: PastedNode[], closed: (i: number) => boolean, primaryBlockId: string): Promise<PastedRows | null> => {
      const at = Date.now()
      const hidden = hiddenIn(listKey(slot.parentId))
      const made = rowsEdit(hidden === undefined ? slot : { ...slot, hidden }, nodes, () => ({ blockId: newBlockId(at), placementId: crypto.randomUUID() }), at)
      if (made === null) return null
      // A row a tag's Template gives rows to, open as it's made, shows them:
      // the main process's way, which reads them.
      if ((slot.under?.facts.children ?? 0) > 0 && made.top.some((_, i) => !closed(i))) return null
      const created = made.edit.ops.filter((op): op is CreateOp => op.kind === 'create')
      const last = made.top[made.top.length - 1]!
      let landed = false
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        collapseRef.current.setManyCollapsed(created.map((op, i) => ({ key: op.placementId, collapsed: closed(i) })))
        // The row a paste replaces is empty in its editor, whatever its list still holds.
      const texts = slot.replace !== null ? new Map([[slot.replace.block.id, '']]) : undefined
      landed = editAtKey({ label, ...made, primaryBlockId, ...(texts !== undefined ? { texts } : {}) })
        // The row a paste takes the place of goes in the commit: its blur
        // stays held off until it has.
        if (landed) await nextFrame()
      })
      if (!landed) return null
      return {
        rows: made.top,
        headingPlacements: created.map((op) => op.placementId),
        sourcePlacements: created.map(() => null),
        lastBlockId: last.blockId,
        refused: 0,
        receipt: { created: made.top, placed: [], restored: [], replaced: slot.replace?.block.id ?? null, tagBlocks: [] },
      }
    },
    [hiddenIn],
  )

  const paste = useCallback(
    async (request: PasteRowsRequest, atKey = false): Promise<PastedRows | null> => {
      // Rows come in as they were where they were copied; text from outside, open.
      const collapsed = readPayload(request.payload)?.collapsed ?? []
      const nodes = atKey ? pastedNodes(request.payload, request.text, request.asClones === true) : null
      const slot = nodes !== null ? slotOf(request.target) : null
      if (nodes !== null && slot !== null) {
        const primary = slot.replace?.block.id ?? (request.target.kind !== 'end' ? rowWhere(request.target.placementId)?.row.block.id : undefined)
        const done = await makeAtKey('paste-rows', slot, nodes, (i) => collapsed[i] ?? false, primary ?? slot.parentId)
        if (done !== null) return done
      }
      return land('paste-rows', () => localDataService.pasteRows(request), () => collapsed)
    },
    [land, slotOf, makeAtKey, rowWhere],
  )

  const duplicate = useCallback(
    async (rows: ClipboardSourceRow[], atKey = false): Promise<PastedRows | null> => {
      // One run of siblings, its copies after its last row, each built from
      // the rows the window holds.
      const found = atKey ? rows.map((r) => (r.placementId === null || r.listed === true ? undefined : rowWhere(r.placementId))) : []
      const run = found.every((f) => f !== undefined && f.list === found[0]?.list) ? (found as Array<NonNullable<(typeof found)[number]>>) : []
      const nodes = run.map((f) => copiedNode(f.row, (id) => heldList(id)))
      const last = run[run.length - 1]
      const slot = last !== undefined && nodes.every((n) => n !== null) ? slotOf({ kind: 'after', placementId: last.row.placement.id }) : null
      if (slot !== null && last !== undefined) {
        // Each copy takes its source's open state, in the order the rows are made.
        const sources: string[] = []
        const walk = (row: BlockWithPlacement) => {
          sources.push(row.placement.id)
          if ((row.facts?.children ?? 0) > 0) for (const r of heldList(row.block.id) ?? []) walk(r)
        }
        for (const f of run) walk(f.row)
        const done = await makeAtKey('duplicate-rows', slot, nodes as PastedNode[], (i) => collapseRef.current.isCollapsed(sources[i] ?? ''), last.row.block.id)
        if (done !== null) return { ...done, sourcePlacements: sources }
      }
      return land(
        'duplicate-rows',
        () => localDataService.duplicateRows({ rows }),
        // Made on this page: each copy takes its source's state here.
        (result) => collapsedOf(result.sourcePlacements),
      )
    },
    [land, collapsedOf, rowWhere, heldList, slotOf, makeAtKey],
  )

  return { paste, duplicate, collapsedOf }
}
