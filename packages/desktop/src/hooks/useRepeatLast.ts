import { useCallback, useEffect, useId, useRef } from 'react'
import { displayTagName, generateKeyBetween } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { useProvideActions } from '../lib/action-registry.js'
import { effectiveKeys, eventMatches, isRecordingKeys } from '../lib/keymap.js'
import { forgetLastAction, lastAction, repeatName, type LastAction } from '../lib/last-action.js'
import { ringRowBell } from '../lib/row-bell.js'
import { topMostSelected } from '../lib/selection-rows.js'
import type { KnownRow, RowsModel } from '../lib/visible-rows.js'
import { historyStore, recordMovePlacement } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'

/**
 * Repeat (backlog #144, docs/plans/repeat-last-action.md): one key does the
 * last tag added or taken off, Move to… or Bring back on… again, on the row
 * with the caret or on a selection of two or more rows, as one undo step.
 *
 * PART 2 (a field set to a value) waits for the rows toolbar's field-setting
 * (#112, part 3): its write joins `LastAction` and `repeatOn` below as one
 * more kind, through that path and no second one of its own. A row that lacks
 * the field is skipped, and the toast says how many rows changed.
 *
 * Mounted by each outline's shell, which owns the selection and the rows.
 */
export function useRepeatLast(containerRef: React.RefObject<HTMLDivElement>): void {
  const { rows } = useOutlinerContext()
  const { selectedIds, clear } = useSelectionContext()
  const { bump } = useDataVersion()
  const latest = useRef({ rows, selectedIds, clear, bump })
  latest.current = { rows, selectedIds, clear, bump }

  const repeat = useCallback(() => {
    const { rows: model, selectedIds: selected, clear: clearSelection, bump: refresh } = latest.current
    void repeatLast(model, selected, clearSelection, refresh)
  }, [])

  // Whether this outline is where the press or the palette's entry lands: the
  // caret is in it, or rows of it are selected with the caret nowhere.
  const holdsFocus = useCallback((): boolean => {
    const active = document.activeElement
    const container = containerRef.current
    if (container === null) return false
    if (active !== null && container.contains(active)) return true
    return latest.current.selectedIds.size > 0 && (active === null || active === document.body)
  }, [containerRef])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const keys = effectiveKeys('row.repeat')
      if (keys === undefined || isRecordingKeys() || !eventMatches(keys, e)) return
      const active = document.activeElement
      // Real form fields keep their keys.
      if (active !== null && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
      if (!holdsFocus()) return
      e.preventDefault()
      repeat()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [holdsFocus, repeat])

  const offer = useId()
  useProvideActions(`repeat:${offer}`, () => {
    const last = lastAction()
    if (last === null || !holdsFocus()) return []
    return [{ id: 'row.repeat', name: repeatName(last), group: 'Row' as const, run: repeat }]
  })
}

async function repeatLast(model: RowsModel, selected: ReadonlySet<string>, clear: () => void, bump: () => void): Promise<void> {
  const action = lastAction()
  const caret = model.rowAt(document.activeElement)
  const many = selected.size >= 2
  const chosen: KnownRow[] = many ? model.known().filter((r) => selected.has(r.key)) : caret === null ? [] : [caret]
  // Nothing remembered, or no row to act on: heard and refused, on the row it would have changed.
  const bell = () => {
    ringRowBell((caret ?? chosen.find((r) => r.el !== null))?.el ?? chosen[0]?.el ?? model.visible()[0]?.el)
  }
  if (action === null || chosen.length === 0) {
    bell()
    return
  }
  const changed = await repeatOn(action, chosen, many ? topMostSelected(model, selected) : chosen)
  if (changed === null) forgetLastAction()
  else if (changed > 0) {
    bump()
    if (many && action.kind === 'move-to') clear()
  }
  if (changed === null || changed === 0) bell()
}

/**
 * Does `action` on the rows, as one undo step. Resolves to how many rows
 * changed, or null when the tag or node it names is gone since.
 */
async function repeatOn(action: LastAction, rows: readonly KnownRow[], placed: readonly KnownRow[]): Promise<number | null> {
  const blockIds = [...new Set(rows.flatMap((r) => (r.blockId === null ? [] : [r.blockId])))]
  // A row that stands in a list of its own, and can leave it: a value row, a day and its like stay.
  const places = placed.filter((r) => r.placementId !== null && r.parentBlockId !== null && r.blockId !== null && r.propertyValueId === null && !r.placeFixed)
  switch (action.kind) {
    case 'tag':
    case 'untag': {
      const { tag } = action
      if (!(await localDataService.searchTags(displayTagName(tag))).includes(tag)) return null
      const adding = action.kind === 'tag'
      return historyStore.batch(
        `repeat-${action.kind}`,
        async () => {
          let changed = 0
          for (const id of blockIds) {
            const has = (await localDataService.getBlockTags(id)).some((t) => t.tag === tag)
            if (has === adding) continue
            if (adding) await localDataService.addTag(id, tag)
            else await localDataService.removeTag(id, tag)
            changed++
          }
          return changed
        },
        blockIds[0] ?? null,
      )
    }
    case 'move-to': {
      const { destinationId } = action
      if (!(await localDataService.existingBlocks([destinationId])).includes(destinationId)) return null
      const moving = places.filter((r) => r.parentBlockId !== destinationId && r.blockId !== destinationId)
      return historyStore.batch(
        'repeat-move-to',
        async () => {
          let changed = 0
          for (const row of moving) {
            const parentId = row.parentBlockId ?? ''
            const own = (await localDataService.getChildren(parentId)).find((c) => c.placement.id === row.placementId)
            if (own === undefined) continue
            const kids = await localDataService.getChildren(destinationId)
            const position = generateKeyBetween(kids[kids.length - 1]?.placement.position ?? null, null)
            try {
              await recordMovePlacement(own.placement.id, parentId, own.placement.position, destinationId, position)
              changed++
            } catch (err) {
              // why: the main process refuses a destination inside the row itself; that row stays.
              console.error('repeat: move to… refused', err)
            }
          }
          return changed
        },
        moving[0]?.blockId ?? null,
      )
    }
    case 'bring-back': {
      const ids = [...new Set(places.flatMap((r) => (r.blockId === null ? [] : [r.blockId])))]
      return historyStore.batch(
        'repeat-bring-back',
        async () => {
          let changed = 0
          for (const id of ids) {
            if ((await localDataService.placeOnDay(id, action.year, action.month, action.day)) !== null) changed++
          }
          return changed
        },
        ids[0] ?? null,
      )
    }
  }
}
