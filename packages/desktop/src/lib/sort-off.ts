import { useSyncExternalStore } from 'react'
import type { BlockView } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

// A row moved by hand in a sorted list can't show where it went, so the move
// asks first (V1, docs/plans/views.md): turn the sort off, and the list shows
// your order with the move in it; or leave both as they are. One question at
// a time, asked by `SortOffDialog`, mounted once.

export interface SortOffQuestion {
  /** What the list is sorted by, as the question names it. */
  by: string
}

let asking: { question: SortOffQuestion; resolve: (yes: boolean) => void } | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(l => l())

export function useSortOffQuestion(): SortOffQuestion | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => asking?.question ?? null,
  )
}

export function answerSortOff(yes: boolean): void {
  const a = asking
  asking = null
  changed()
  a?.resolve(yes)
}

function ask(question: SortOffQuestion): Promise<boolean> {
  asking?.resolve(false)
  return new Promise((resolve) => {
    asking = { question, resolve }
    changed()
  })
}

/** What a sort is by, in words. */
export async function sortWords(view: BlockView): Promise<string> {
  switch (view.sort?.by) {
    case 'text':
      return 'text'
    case 'created':
      return 'date created'
    case 'edited':
      return 'date edited'
    case 'field': {
      const id = view.sort.propertyId
      const name = id === null ? '' : (await localDataService.getBlock(id).catch(() => /* why: a property that is gone has no name; the label says "a property". */ null))?.content ?? ''
      return name.trim() || 'a property'
    }
    default:
      return ''
  }
}

/**
 * Before a row moves by hand into or within `parentId`'s list: true when the
 * list isn't sorted, or when the answer was to turn its sort off, which is
 * then done (its group and filter stay). False leaves the move undone.
 */
export async function moveIntoSortedList(parentId: string): Promise<boolean> {
  const view = await localDataService.getBlockView(parentId)
  if (view === null || view.sort === null) return true
  if (!(await ask({ by: await sortWords(view) }))) return false
  await localDataService.setBlockView(parentId, { ...view, sort: null })
  return true
}
