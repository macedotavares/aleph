// The data service's writes that act on a row, each making the copy of a row
// a day draws from no block before it runs (backlog #1586,
// docs/plans/calendar-tags.md, part 3). A gesture made at the key makes its
// copies with its own edit (`outline-edit.ts`); these are the gestures that
// go the main process's way: a tag, a property, a drop the window can't
// place, a paste. The copies and the write are one undo step. A write left out of the list reaches the main process
// with the drawn row's ids, which it holds no row for, and is refused.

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

/** Where a call puts its row, when it is one that places. */
function placeOf(name: string, args: readonly unknown[]): Array<readonly [string | null, string]> {
  const at = (PLACES as Partial<Record<string, readonly [number, number]>>)[name]
  if (at === undefined) return []
  const parent = args[at[0]]
  const position = args[at[1]]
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
 * How the copies are made, then the write run: `drawn-edits.ts` gives it as
 * it loads, since it needs the history and the lists on screen, which need
 * the data service this module wraps.
 */
type DrawnMaker = (ids: string[], how: { alone: boolean; places: Array<readonly [string | null, string]> }, run: () => unknown) => unknown

let maker: DrawnMaker | null = null

export function setDrawnMaker(make: DrawnMaker): void {
  maker = make
}

/** `service`, each write that names a row making a drawn row's copy first, in one undo step with it. */
export function makingDrawnRows<T extends object>(service: T): T {
  return new Proxy(service, {
    get(target, name, receiver) {
      const member: unknown = Reflect.get(target, name, receiver)
      if (typeof member !== 'function' || typeof name !== 'string' || !namesARow.has(name)) return member
      return (...args: unknown[]): unknown => {
        const call = (): unknown => Reflect.apply(member, target, args)
        if (maker === null || !anyDrawn()) return call()
        const drawn = drawnAmong(args)
        const places = placeOf(name, args).filter(([parent]) => parent !== null && drawnUnder(parent).length > 0)
        if (drawn.length === 0 && places.length === 0) return call()
        return maker(drawn, { alone: takesAway.has(name), places }, call)
      }
    },
  })
}
