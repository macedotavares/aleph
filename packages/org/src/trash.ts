// The trash file's own keys, and the graft that reads it with the org file
// (EA4, docs/plans/ea4-trash-from-the-index.md).
//
// `.aleph/trash.org` holds each entry of the Trash as a top-level heading,
// written as the org file writes the block where it stood. `:TRASHED:` says
// when it went; each `:TRASHED_FROM:` line names a place it held: the
// parent, the row before it there, and `reference` when the place was one.
// Before a load, `graftTrash` puts each entry back under its first place
// that the org file still has, after its row, and every other place as a
// placement line, so the load builds the whole outline in one pass.

import { CODE_KIND, DAYS_BLOCK_ID, codeTitle, dateOfId, datedIdOfHeading, dayBlockId, dayHeading, formatOrgLink, monthBlockId, monthHeading, present, readDayHeading, readMonthHeading, readYearHeading, yearBlockId } from '@aleph/shared'
import { plainOrgBlock } from './fragment.js'
import { flattenOrgLabel, parsePlacementLine } from './links.js'
import { LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, type OrgBlock } from './types.js'

/** A place a trashed block held. */
export interface TrashPlace {
  parentId: string
  /** The row before it there that a load finds again; null when it came first. */
  afterId: string | null
  /** Held by reference (`[[ref:…]]`), as a Fields binding is. */
  reference: boolean
}

/** A place's line in the drawer: the parent's link, the row before it, and `reference` when it was one. */
export function formatTrashPlace(place: TrashPlace, label: (id: string) => string): string {
  let line = formatOrgLink(place.parentId, label(place.parentId))
  if (place.afterId !== null) line += ` after ${formatOrgLink(place.afterId, label(place.afterId))}`
  if (place.reference) line += ' reference'
  return line
}

const LINK_ID = /\[\[id:([^\]]+)\]/gu

/** A place as `formatTrashPlace` writes it, or null when it names no parent. */
export function parseTrashPlace(raw: string): TrashPlace | null {
  const ids = [...raw.matchAll(LINK_ID)].map(m => present(m[1]).trim())
  if (ids.length === 0) return null
  return { parentId: present(ids[0]), afterId: ids[1] ?? null, reference: /\sreference$/u.test(raw.trim()) }
}

/** The org file's headings with the trash's put back, and what the trash holds. */
export interface GraftedTrash {
  blocks: OrgBlock[]
  /** Each trashed heading's id, and when it went. */
  trashed: Map<string, number>
}

/** One heading set under a parent: an entry's rows, or a placement line. */
interface Item {
  /** The block placed: what a later item's `after` names. */
  id: string
  afterId: string | null
  blocks: OrgBlock[]
}

/**
 * The org file's headings `main` with the trash file's `trash` put back.
 * An entry whose id the org file holds again (put back in Emacs) is dropped,
 * as is a heading inside one: the org file wins. A place whose row before it
 * is gone goes last under its parent; an entry with no parent left goes to
 * the Library, as Restore files an orphan.
 */
export function graftTrash(files: readonly OrgBlock[], trash: readonly OrgBlock[]): GraftedTrash {
  const trashed = new Map<string, number>()
  if (trash.length === 0) return { blocks: [...files], trashed }
  const main = withCalendarPlaces(files, trash)

  // Where each heading's subtree ends, and each id's heading.
  const end = subtreeEnds(main)
  const at = new Map<string, number>()
  main.forEach((b, i) => {
    if (b.id !== null && !at.has(b.id)) at.set(b.id, i)
  })

  const byParent = new Map<number, Item[]>()
  const place = (parent: number, item: Item) => {
    const list = byParent.get(parent)
    if (list) list.push(item)
    else byParent.set(parent, [item])
  }
  const linkLine = (b: OrgBlock, p: { reference: boolean; level: number }): OrgBlock => {
    const label = b.kind === CODE_KIND ? codeTitle(b.content) : flattenOrgLabel(b.content)
    return plainOrgBlock(formatOrgLink(present(b.id, 'a block id'), label, p.reference ? 'ref' : 'id'), p.level)
  }
  const resolved = (raw: readonly string[]) =>
    raw.map(parseTrashPlace).filter((p): p is TrashPlace => p !== null && at.has(p.parentId))

  for (const entry of entries(trash)) {
    const root = present(entry[0])
    if (root.id === null || root.trashedAt === null || at.has(root.id)) continue
    const rows = withoutHeld(entry, at)
    const places = resolved(root.trashedFrom)
    const home = places[0] ?? orphanPlace(at)
    if (home === null) continue
    const parent = present(at.get(home.parentId))
    const shift = present(main[parent]).level
    place(parent, { id: root.id, afterId: home.afterId, blocks: rows.map(b => ({ ...b, level: b.level + shift })) })
    for (const p of places.slice(1)) {
      const under = present(at.get(p.parentId))
      place(under, { id: root.id, afterId: p.afterId, blocks: [linkLine(root, { reference: p.reference, level: present(main[under]).level + 1 })] })
    }
    for (const b of rows) {
      if (b.id === null || b.trashedAt === null) continue
      trashed.set(b.id, b.trashedAt)
      // A block trashed inside the entry: its places outside it.
      if (b === root) continue
      for (const p of resolved(b.trashedFrom)) {
        const under = present(at.get(p.parentId))
        place(under, { id: b.id, afterId: p.afterId, blocks: [linkLine(b, { reference: p.reference, level: present(main[under]).level + 1 })] })
      }
    }
  }

  // Where each item goes, in the order the places name.
  const inserts = new Map<number, Array<{ level: number; blocks: OrgBlock[] }>>()
  for (const [parent, items] of byParent) {
    const level = present(main[parent]).level
    for (const [index, list] of ordered(main, end, parent, items)) {
      const slot = inserts.get(index) ?? []
      for (const item of list) slot.push({ level, blocks: item.blocks })
      inserts.set(index, slot)
    }
  }
  const blocks: OrgBlock[] = []
  const emit = (index: number) => {
    // A deeper parent's last rows come before the shallower parent's next.
    const slot = inserts.get(index)
    if (slot === undefined) return
    for (const s of slot.map((s, i) => ({ ...s, i })).sort((a, b) => b.level - a.level || a.i - b.i)) blocks.push(...s.blocks)
  }
  main.forEach((b, i) => {
    emit(i)
    blocks.push(b)
  })
  emit(main.length)
  return { blocks, trashed }
}

/**
 * `main` with a heading for each month and day of the calendar, and the
 * year above it, that a trashed block's place names and the files leave out
 * for holding no rows (EA12c): its id holds its date, so a load makes it
 * where it stood, and the row goes back to it, as the index that wrote the
 * trash file holds it (EA13d).
 */
function withCalendarPlaces(main: readonly OrgBlock[], trash: readonly OrgBlock[]): readonly OrgBlock[] {
  const held = new Set(main.map(b => b.id))
  const named = new Set<string>()
  for (const b of trash) {
    for (const raw of b.trashedFrom) {
      const place = parseTrashPlace(raw)
      if (place !== null && !held.has(place.parentId) && dateOfId(place.parentId) !== null) named.add(place.parentId)
    }
  }
  const calendar = main.findIndex(b => b.id === DAYS_BLOCK_ID)
  if (named.size === 0 || calendar === -1) return main
  const out = [...main]
  for (const id of [...named].sort()) {
    const { y, m, d } = present(dateOfId(id), 'a calendar date')
    const chain: Array<[string, string]> = [[yearBlockId(y), String(y)], [monthBlockId(y, m), monthHeading(y, m)]]
    if (d !== null) chain.push([dayBlockId(y, m, d), dayHeading(y, m, d)])
    let parent = calendar
    for (const [depth, [own, title]] of chain.entries()) {
      const end = subtreeEnds(out)
      const order = present(dateOrder(depth + 1, title), 'a calendar date')
      // In date order among its siblings, as a session places it
      // (`calendarPosition`): before the first that names a later date, or
      // else after the last that names one. A sibling's date is its
      // heading's, whatever its id: a month made before ids held their
      // dates (EA13) has a random one, and by id this one went first.
      let before = -1
      let lastDated = -1
      let found = -1
      for (let j = parent + 1; j < present(end[parent]); j = present(end[j])) {
        // By its id, or by its heading's date: a month or a day written bare
        // has no id in the text (docs/plans/leaner-files.md), and a month
        // made before ids held their dates has a random one.
        if (present(out[j]).id === own || datedIdOfHeading(present(out[j]).content) === own) found = j
        const at = dateOrder(depth + 1, present(out[j]).content)
        if (at === null) continue
        if (at > order && before === -1) before = j
        lastDated = j
      }
      if (found === -1) {
        const at = before !== -1 ? before : lastDated !== -1 ? present(end[lastDated]) : present(end[parent])
        out.splice(at, 0, { ...plainOrgBlock(title, present(out[parent]).level + 1), id: own })
        found = at
      } else if (present(out[found]).id === null) {
        // Written bare: the id its date gives it, as the load gives it
        // (`datedId`), so the entry finds its place under it.
        out[found] = { ...present(out[found]), id: own }
      }
      parent = found
    }
  }
  return out
}

/** The date a calendar heading names at `depth` (1 a year, 2 a month, 3 a day), as a number that sorts as the dates do; null for any other heading. */
function dateOrder(depth: number, heading: string): number | null {
  if (depth === 1) return readYearHeading(heading)
  if (depth === 2) {
    const month = readMonthHeading(heading)
    return month === null ? null : month.y * 100 + month.m
  }
  const day = readDayHeading(heading)
  return day === null ? null : day.y * 10000 + day.m * 100 + day.d
}

/** The trash file's entries: each top-level heading with its rows. */
function entries(trash: readonly OrgBlock[]): OrgBlock[][] {
  const out: OrgBlock[][] = []
  for (const b of trash) {
    if (b.level === 1 || out.length === 0) out.push([b])
    else present(out[out.length - 1]).push(b)
  }
  return out.filter(e => present(e[0]).level === 1)
}

/** `entry` without the headings the org file holds, and the rows under them. */
function withoutHeld(entry: OrgBlock[], held: ReadonlyMap<string, number>): OrgBlock[] {
  const out: OrgBlock[] = []
  let skipBelow: number | null = null
  for (const b of entry) {
    if (skipBelow !== null && b.level > skipBelow) continue
    skipBelow = null
    if (b !== entry[0] && b.id !== null && held.has(b.id)) {
      skipBelow = b.level
      continue
    }
    out.push(b)
  }
  return out
}

/** An entry with no place left: the Library, or Root when the file has no Library. */
function orphanPlace(at: ReadonlyMap<string, number>): TrashPlace | null {
  for (const parentId of [LIBRARY_BLOCK_ID, ROOT_BLOCK_ID]) {
    if (at.has(parentId)) return { parentId, afterId: null, reference: false }
  }
  return null
}

/** For each heading, the index its subtree ends before. */
function subtreeEnds(blocks: readonly OrgBlock[]): number[] {
  const end = new Array<number>(blocks.length).fill(blocks.length)
  const open: number[] = []
  blocks.forEach((b, i) => {
    while (open.length > 0 && present(blocks[present(open[open.length - 1])]).level >= b.level) end[present(open.pop())] = i
    open.push(i)
  })
  return end
}

/** The id a child heading places: its own, or the block its placement line names. */
function placedId(b: OrgBlock): string | null {
  return b.id ?? parsePlacementLine(b.content)?.uuid ?? null
}

/**
 * The items under `parent`, by the index each goes before: after the row it
 * names, first, or last when its row is gone; an item after another follows
 * it.
 */
function ordered(main: readonly OrgBlock[], end: readonly number[], parent: number, items: Item[]): Map<number, Item[]> {
  const childEnd = new Map<string, number>()
  for (let j = parent + 1; j < present(end[parent]); j = present(end[j])) {
    const id = placedId(present(main[j]))
    if (id !== null && !childEnd.has(id)) childEnd.set(id, present(end[j]))
  }
  const ids = new Set(items.map(i => i.id))
  const after = new Map<string, Item[]>()
  const anchored: Array<[number, Item]> = []
  for (const item of items) {
    if (item.afterId !== null && !childEnd.has(item.afterId) && ids.has(item.afterId) && item.afterId !== item.id) {
      after.set(item.afterId, [...(after.get(item.afterId) ?? []), item])
      continue
    }
    const index = item.afterId === null ? parent + 1 : (childEnd.get(item.afterId) ?? present(end[parent]))
    anchored.push([index, item])
  }
  const out = new Map<number, Item[]>()
  const seen = new Set<Item>()
  const chain = (item: Item, list: Item[]) => {
    if (seen.has(item)) return
    seen.add(item)
    list.push(item)
    for (const next of after.get(item.id) ?? []) chain(next, list)
  }
  for (const [index, item] of anchored) {
    const list = out.get(index) ?? []
    chain(item, list)
    out.set(index, list)
  }
  // A chain that never reaches an anchor (an edit made a loop): last.
  for (const item of items) {
    if (seen.has(item)) continue
    const list = out.get(present(end[parent])) ?? []
    chain(item, list)
    out.set(present(end[parent]), list)
  }
  return out
}
