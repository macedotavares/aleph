// The data service's writes that act on a row, each making the copy of a row
// a day draws from no block before it runs (backlog #1586,
// docs/plans/calendar-tags.md, part 3). A gesture made at the key makes its
// copies with its own edit (`outline-edit.ts`); these are the gestures that
// go the main process's way: a tag, a property, a drop the window can't
// place, a paste. The copies and the write are one undo step. A write left out of the list reaches the main process
// with the drawn row's ids, which it holds no row for, and is refused.

import type { NewRowOpts, SearchQuery } from '@aleph/shared'
import { executeDrawnSearch } from '../lib/calendar-ipc.js'
import { anyDrawn, drawnEntry, drawnUnder } from '../lib/drawn-rows.js'

/** The writes that take a row away: its copy is made alone, with none of the rows above it. */
const TAKES_AWAY = ['deleteRendering', 'deleteRenderings', 'trashBlock', 'trashBlocks', 'removePlacement'] as const

/**
 * The writes that name a row, by its block or its placement, among their
 * arguments. Each is a member of the data service, which
 * `drawn-edits.test.ts` holds: this module can't name that type, since the
 * service wraps itself with it.
 */
export const NAMES_A_ROW = [
  ...TAKES_AWAY,
  'addPropertyValue',
  'addTag',
  'addTagToBlocks',
  'bindTypedFieldRow',
  'connectTrail',
  'convertToClone',
  'createBlock',
  'createPlacement',
  'duplicateRows',
  'fillFieldDefault',
  'hideBlockField',
  'keepTrail',
  'movePlacement',
  'pasteRows',
  'pinBlock',
  'placeOnDay',
  'reifyPlacementToWrapper',
  'setBlockKind',
  'setBlockNote',
  'setBlockView',
  'setCodeHeader',
  'setDatePropertyValue',
  'setFieldOnBlocks',
  'setSearchQuery',
  'setTaskState',
  'showBlockField',
  'unhideBlockField',
  'updateBlock',
] as const

const takesAway: ReadonlySet<string> = new Set(TAKES_AWAY)
const namesARow: ReadonlySet<string> = new Set(NAMES_A_ROW)

/** The writes that put a row somewhere: where their arguments hold the list it goes into, and its position there. */
const PLACES: Partial<Record<(typeof NAMES_A_ROW)[number], readonly [parent: number, position: number]>> = {
  createBlock: [2, 3],
  createPlacement: [1, 2],
  movePlacement: [1, 2],
}

/**
 * The position a new row takes, for the rule of the drawn rows around it
 * (`drawnAroundPlace`): `given`, or, for a row that names the one it goes
 * beside (`NewRowOpts`), which leaves its key to the main process, a string
 * that sorts right where it goes. No key sorts between one and that key with
 * a lowest character after it. Null for a row last in its list, below them all.
 */
function newRowPosition(given: unknown, opts: NewRowOpts = {}): unknown {
  if (opts.after !== undefined) return `${opts.after}\u0000`
  if (opts.before !== undefined) return opts.before
  if (opts.end !== undefined) return opts.end === 'first' ? '' : null
  return given
}

/** Where a call puts its row, when it is one that places. */
function placeOf(name: string, args: readonly unknown[]): Array<readonly [string | null, string]> {
  const at = (PLACES as Partial<Record<string, readonly [number, number]>>)[name]
  if (at === undefined) return []
  const parent = args[at[0]]
  const position = name === 'createBlock' ? newRowPosition(args[at[1]], args[4] as NewRowOpts | undefined) : args[at[1]]
  return (typeof parent === 'string' || parent === null) && typeof position === 'string' ? [[parent, position]] : []
}

/** The drawn rows a call's arguments name: its strings, and those inside its arrays and objects, as deep as a request's rows lie. */
function drawnAmong(args: readonly unknown[]): string[] {
  const out: string[] = []
  const take = (value: unknown, deep: number): void => {
    if (typeof value === 'string') {
      if (drawnEntry(value) !== undefined) out.push(value)
    } else if (deep > 0 && Array.isArray(value)) {
      for (const v of value) take(v, deep - 1)
    } else if (deep > 0 && value !== null && typeof value === 'object') {
      for (const v of Object.values(value)) take(v, deep - 1)
    }
  }
  for (const arg of args) take(arg, 3)
  return out
}

/**
 * What this module asks of `drawn-edits.ts`, given as that module loads: it
 * needs the history and the lists on screen, which need the data service
 * this module wraps. `after`: the copies made, then the write run. `waits`:
 * whether a drawn row still has no copy.
 */
interface DrawnMaker {
  after: (ids: string[], how: { alone: boolean; places: Array<readonly [string | null, string]> }, run: () => unknown) => unknown
  waits: (id: string) => boolean
}

let maker: DrawnMaker | null = null

export function setDrawnMaker(make: DrawnMaker): void {
  maker = make
}

/**
 * A drawn search row's reads (part 4), answered here while it has no copy:
 * its query is the Template search's, which the drawn row came with, and
 * its results are run whole for it and kept nowhere (`execute_drawn_search`).
 * Undefined for any other read, which goes to the service.
 */
function drawnSearchRead(name: string, args: readonly unknown[]): Promise<unknown> | undefined {
  if (name !== 'getSearchQuery' && name !== 'executeSearchQuery') return undefined
  const id = args[0]
  const entry = typeof id === 'string' ? drawnEntry(id) : undefined
  if (entry === undefined || maker?.waits(entry.row.block.id) !== true) return undefined
  if (name === 'getSearchQuery') return Promise.resolve(entry.query ?? null)
  const under = entry.row.placement.parentId
  return under === null ? Promise.resolve([]) : executeDrawnSearch(entry.sourceId, under, entry.nodeId, args[1] as SearchQuery)
}

/**
 * `service`, each write that names a row making a drawn row's copy first, in
 * one undo step with it, and a drawn search row's reads answered for it.
 */
export function makingDrawnRows<T extends object>(service: T): T {
  return new Proxy(service, {
    get(target, name, receiver) {
      const member: unknown = Reflect.get(target, name, receiver)
      if (typeof member !== 'function' || typeof name !== 'string') return member
      if (name === 'getSearchQuery' || name === 'executeSearchQuery') {
        return (...args: unknown[]): unknown => (anyDrawn() ? drawnSearchRead(name, args) : undefined) ?? Reflect.apply(member, target, args)
      }
      if (!namesARow.has(name)) return member
      return (...args: unknown[]): unknown => {
        const call = (): unknown => Reflect.apply(member, target, args)
        if (maker === null || !anyDrawn()) return call()
        const drawn = drawnAmong(args)
        const places = placeOf(name, args).filter(([parent]) => parent !== null && drawnUnder(parent).length > 0)
        if (drawn.length === 0 && places.length === 0) return call()
        return maker.after(drawn, { alone: takesAway.has(name), places }, call)
      }
    },
  })
}
