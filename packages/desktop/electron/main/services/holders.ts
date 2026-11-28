// A node's holders as References and the named sections list them (EA15b
// part 9, E39, docs/plans/ea15-the-budgets.md): the values that hold it,
// each with its field's name and definition, its holder, the holder's last
// edit, whether the value names the node itself, and the section its field
// lists the holder under. Read light, once a list (`readHolders`), sorted in
// References' order (`compareHolders`), and each holder's place picked for a
// window's rows alone (`canonicalPlaces`). Before this, every window read
// every holder's canonical place and section to cut a few hundred: 0.65 s a
// call at 500k blocks for a node 56,484 values name.
//
// A node many values name is kept sorted in the main process
// (`holders-kept.ts`); `holdersOf` reads it there when it is, and whole
// otherwise. This file imports nothing that imports `placements.ts`, which
// reads it.

import { statement } from '../db/statements.js'
import { calendarDayDate } from './calendar-blocks.js'
import type { Ctx } from './context.js'
import { DATE_VALUES_COVERING_DAY_SQL } from './date-values.js'
import { CANONICAL_ORDER, HOLDER_VALUES_SQL, holderOtherValuesSql, holderValuesAmongSql } from './node-places.js'
import { sectionsByField } from './tag-field-settings.js'

/** One value holding a node, as References lists it. */
export interface HolderEntry {
  /** The field's name, as its holder's row keeps it. */
  key: string
  propertyId: string | null
  holder: string
  /** The value's id. */
  value: string
  /** The holder's last edit. */
  at: number
  /** The value names the node itself; false for a value that mentions it beside other words, and for a Date value covering a day. */
  direct: boolean
  /** The section its field lists the holder under, for a direct value; null where it stays in References. */
  section: string | null
}

/**
 * Two strings by code point, as SQLite's byte order compares UTF-8: a
 * UTF-16 code unit of a surrogate pair sorts after every other unit of the
 * Basic Multilingual Plane, where JavaScript's `<` puts it before those
 * from U+E000.
 */
function byCodePoint(a: string, b: string): number {
  if (a === b) return 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    let x = a.charCodeAt(i)
    let y = b.charCodeAt(i)
    if (x === y) continue
    if (x >= 0xd800 && x <= 0xdfff) x += 0x2000
    else if (x >= 0xe000) x -= 0x800
    if (y >= 0xd800 && y <= 0xdfff) y += 0x2000
    else if (y >= 0xe000) y -= 0x800
    return x - y
  }
  return a.length - b.length
}

/** References' order: the field's name in byte order, the holder's newest edit first, the holder's id, the value's id (decision 4). */
export function compareHolders(a: HolderEntry, b: HolderEntry): number {
  return (
    byCodePoint(a.key, b.key) ||
    b.at - a.at ||
    (a.holder < b.holder ? -1 : a.holder > b.holder ? 1 : 0) ||
    (a.value < b.value ? -1 : a.value > b.value ? 1 : 0)
  )
}

type Row = [key: string, propertyId: string | null, holder: string, value: string, at: number, direct?: number | null]

/** The day's SQL when `nodeId` is a calendar day, with its date, or neither. */
function dayOf(ctx: Ctx, nodeId: string): { sql: string | null; binds: string[] } {
  const date = calendarDayDate(ctx.db, nodeId)
  return date === null ? { sql: null, binds: [] } : { sql: DATE_VALUES_COVERING_DAY_SQL, binds: [date, date, date] }
}

/** Rows as entries, each direct one's section read with the others'. */
function entriesOf(ctx: Ctx, rows: ReadonlyArray<{ row: Row; direct: boolean }>): HolderEntry[] {
  const out: HolderEntry[] = rows.map(({ row: [key, propertyId, holder, value, at], direct }) => ({
    key,
    propertyId,
    holder,
    value,
    at,
    direct,
    section: null,
  }))
  const direct = out.flatMap((e, i) => (e.direct ? [i] : []))
  const sections = sectionsByField(
    ctx.db,
    direct.map((i) => ({ blockId: out[i]!.holder, propertyId: out[i]!.propertyId })),
  )
  direct.forEach((i, k) => {
    out[i]!.section = sections[k] ?? null
  })
  return out
}

/** Every value holding `nodeId`, each once, with its section, in References' order. */
export function readHolders(ctx: Ctx, nodeId: string): HolderEntry[] {
  const day = dayOf(ctx, nodeId)
  const seen = new Set<string>()
  const rows: Array<{ row: Row; direct: boolean }> = []
  for (const row of statement(ctx.db, HOLDER_VALUES_SQL, { raw: true }).all(nodeId) as Row[]) {
    if (seen.has(row[3])) continue
    seen.add(row[3])
    rows.push({ row, direct: true })
  }
  for (const row of statement(ctx.db, holderOtherValuesSql(day.sql), { raw: true }).all(nodeId, nodeId, ...day.binds) as Row[]) {
    if (seen.has(row[3])) continue
    seen.add(row[3])
    rows.push({ row, direct: false })
  }
  return entriesOf(ctx, rows).sort(compareHolders)
}

/** The values of `holderIds` that hold `nodeId`, as `readHolders` lists them, unsorted: a kept list's holders read again. */
export function holdersAmong(ctx: Ctx, nodeId: string, holderIds: readonly string[]): HolderEntry[] {
  if (holderIds.length === 0) return []
  const day = dayOf(ctx, nodeId)
  const seen = new Set<string>()
  const rows: Array<{ row: Row; direct: boolean }> = []
  for (const row of statement(ctx.db, holderValuesAmongSql(day.sql), { raw: true }).all(
    nodeId,
    JSON.stringify([...new Set(holderIds)]),
    nodeId,
    nodeId,
    nodeId,
    ...day.binds,
  ) as Row[]) {
    if (seen.has(row[3])) continue
    seen.add(row[3])
    rows.push({ row, direct: row[5] === 1 })
  }
  return entriesOf(ctx, rows)
}

/** "Appears as": the entries no section takes, grouped by the field's name in their order, one holder a value. */
export function fieldGroups(entries: readonly HolderEntry[]): Array<{ name: string; propertyId: string | null; holders: string[] }> {
  const groups: Array<{ name: string; propertyId: string | null; holders: string[] }> = []
  const byName = new Map<string, { name: string; propertyId: string | null; holders: string[] }>()
  for (const e of entries) {
    if (e.section !== null) continue
    let group = byName.get(e.key)
    if (group === undefined) {
      group = { name: e.key, propertyId: e.propertyId, holders: [] }
      byName.set(e.key, group)
      groups.push(group)
    }
    group.holders.push(e.holder)
  }
  return groups
}

/**
 * The named sections, in their entries' order, each with its fields and its
 * holders, a holder once a section: a holder's section is the one its
 * field's setting names, its tag's or the field's own
 * (docs/plans/inverse-by-tag.md), so one field's holders can split across
 * sections, and two fields or tags with one name share one.
 */
export function namedSections(entries: readonly HolderEntry[]): Array<{ name: string; propertyIds: string[]; holders: string[] }> {
  const sections: Array<{ name: string; propertyIds: string[]; holders: string[]; seen: Set<string> }> = []
  const byName = new Map<string, (typeof sections)[number]>()
  for (const e of entries) {
    if (e.section === null) continue
    let section = byName.get(e.section)
    if (section === undefined) {
      section = { name: e.section, propertyIds: [], holders: [], seen: new Set() }
      byName.set(e.section, section)
      sections.push(section)
    }
    // A section is a definition's: an entry with none has no section.
    if (e.propertyId !== null && !section.propertyIds.includes(e.propertyId)) section.propertyIds.push(e.propertyId)
    // One row per holder: a block holding two fields of one name is listed once.
    if (section.seen.has(e.holder)) continue
    section.seen.add(e.holder)
    section.holders.push(e.holder)
  }
  return sections.map(({ name, propertyIds, holders }) => ({ name, propertyIds, holders }))
}

/**
 * Each holder's canonical place (`CANONICAL_ORDER`), in the order given, a
 * holder given twice placed twice: the rows of a window, picked for it alone
 * in one statement, a lookup a holder (decision 5: 2.5 to 2.9 ms per 100
 * rows at any size). A holder with no place left since is left out.
 */
export function canonicalPlaces(ctx: Ctx, holderIds: readonly string[]): string[] {
  if (holderIds.length === 0) return []
  const placed = new Map(
    statement(
      ctx.db,
      `SELECT j.value, (SELECT id FROM placements WHERE block_id = j.value ORDER BY ${CANONICAL_ORDER} LIMIT 1) FROM json_each(?) j`,
      { raw: true },
    ).all(JSON.stringify([...new Set(holderIds)])) as Array<[string, string | null]>,
  )
  const out: string[] = []
  for (const id of holderIds) {
    const place = placed.get(id)
    if (place !== undefined && place !== null) out.push(place)
  }
  return out
}

/** A node's holders: kept, for a node many values name a window has asked for (`holders-kept.ts`), or read whole. */
export function holdersOf(ctx: Ctx, nodeId: string): readonly HolderEntry[] {
  return ctx.holders?.keptOf(nodeId) ?? readHolders(ctx, nodeId)
}
