// Three-way merges of what a bucket holds (backlog #1378, docs/plans/seeded-apart-rejoin.md, §3): a computer that
// seeded its own document joins the workspace's again, and makes again, as new edits of its own, what it changed since
// its seed. Each merge takes the seed's value (`base`), its own (`mine`) and the joined document's (`theirs`): a key it
// changed takes its value, any other keeps the joined one, as Loro merges two computers' edits made at once. Pure: no
// store, no database.

import type { DocumentEntry } from '@aleph/shared'
import type { BlockRecord, OwnValue, SettingsRow } from './reader.js'
import { same } from './doc-read.js'

/** A record merged, and the two texts when both sides changed it apart: the landing keeps the later, the other beside it. */
export interface MergedRecord {
  value: BlockRecord | null
  text?: { mine: string; theirs: string }
}

/** Whether two records hold the same, tags in any order. */
export const sameRecord = (a: BlockRecord | null, b: BlockRecord | null): boolean =>
  a === null || b === null
    ? a === b
    : same(a.own, b.own) && same([...a.tags].sort(), [...b.tags].sort()) && same(Object.fromEntries(a.fields), Object.fromEntries(b.fields))

/** Key by key: mine's where it differs from base's, else theirs'; a key absent counts as a value. */
function ownKeys<T>(base: ReadonlyMap<string, T>, mine: ReadonlyMap<string, T>, theirs: ReadonlyMap<string, T>): Map<string, T> {
  const out = new Map<string, T>()
  for (const k of new Set([...base.keys(), ...mine.keys(), ...theirs.keys()])) {
    const from = same(mine.get(k), base.get(k)) ? theirs : mine
    const v = from.get(k)
    if (v !== undefined) out.set(k, v)
  }
  return out
}

/** A block's record merged three ways. */
export function mergeRecord(base: BlockRecord | null, mine: BlockRecord | null, theirs: BlockRecord | null): MergedRecord {
  if (sameRecord(mine, base)) return { value: theirs }
  if (sameRecord(theirs, base)) return { value: mine }
  // A delete of mine.
  if (mine === null) return { value: null }
  // A block of mine, or an edit of mine that brings it back.
  if (base === null || theirs === null) return { value: mine }
  const asMap = (r: BlockRecord) => new Map(Object.entries(r.own))
  const own = ownKeys(asMap(base), asMap(mine), asMap(theirs))
  const text = bothTexts(base, mine, theirs, own)
  const baseTags = new Set(base.tags)
  const mineTags = new Set(mine.tags)
  const tags = new Set([...theirs.tags.filter((x) => !baseTags.has(x) || mineTags.has(x)), ...mine.tags.filter((x) => !baseTags.has(x))])
  const value: BlockRecord = {
    own: Object.fromEntries(own),
    tags: [...tags].sort(),
    fields: ownKeys(base.fields, mine.fields, theirs.fields),
  }
  return text === undefined ? { value } : { value, text }
}

/** Where both sides changed the text apart: `own` keeps theirs' text and time, and the two texts are returned. */
function bothTexts(base: BlockRecord, mine: BlockRecord, theirs: BlockRecord, own: Map<string, OwnValue>): MergedRecord['text'] {
  const [b, m, t] = [base.own['text'], mine.own['text'], theirs.own['text']]
  if (same(m, b) || same(t, b) || same(m, t)) return undefined
  for (const k of ['text', 'updated']) {
    const v = theirs.own[k]
    if (v === undefined) own.delete(k)
    else own.set(k, v)
  }
  return { mine: typeof m === 'string' ? m : '', theirs: typeof t === 'string' ? t : '' }
}

const key = (e: DocumentEntry) => e.b
const sameEntries = (a: readonly DocumentEntry[], b: readonly DocumentEntry[]): boolean =>
  a.length === b.length && a.every((e, i) => e.b === b.at(i)?.b && (e.r ?? 0) === (b.at(i)?.r ?? 0))

/**
 * A child list merged three ways: the joined order, less the entries mine
 * removed, plus the entries mine added, each after the entry before it in
 * mine that the result holds (at the start with none), kept whole with its
 * move stamps; then the reference mark mine changed.
 */
export function mergeList(base: readonly DocumentEntry[], mine: readonly DocumentEntry[], theirs: readonly DocumentEntry[]): DocumentEntry[] {
  if (sameEntries(mine, base)) return [...theirs]
  if (sameEntries(theirs, base)) return [...mine]
  const inBase = new Set(base.map(key))
  const inMine = new Set(mine.map(key))
  const out = theirs.filter((e) => !inBase.has(e.b) || inMine.has(e.b)).map((e) => ({ ...e }))
  mine.forEach((e, i) => {
    if (!inBase.has(e.b) && !out.some((o) => o.b === e.b)) out.splice(afterMine(out, mine, i), 0, { ...e })
  })
  markAsMine(out, base, mine)
  return out
}

/** Where mine's entry `i` goes in `out`: after the nearest entry before it in mine that `out` holds; at the start with none. */
function afterMine(out: readonly DocumentEntry[], mine: readonly DocumentEntry[], i: number): number {
  for (let j = i - 1; j >= 0; j--) {
    const k = out.findIndex((o) => o.b === mine.at(j)?.b)
    if (k !== -1) return k + 1
  }
  return 0
}

/** The reference mark set to mine's on each entry whose mark mine changed from base's. */
function markAsMine(out: DocumentEntry[], base: readonly DocumentEntry[], mine: readonly DocumentEntry[]): void {
  const baseR = new Map(base.map((e) => [e.b, e.r ?? 0]))
  for (const e of mine) {
    const was = baseR.get(e.b)
    const o = out.find((x) => x.b === e.b)
    if (was === undefined || was === (e.r ?? 0) || o === undefined) continue
    if (e.r === 1) o.r = 1
    else delete o.r
  }
}

/** An owner's settings rows merged three ways, by key: mine's where it differs from base's, else theirs'; a row absent counts as a value. */
export function mergeRows(base: readonly SettingsRow[], mine: readonly SettingsRow[], theirs: readonly SettingsRow[]): SettingsRow[] {
  const byKey = (rows: readonly SettingsRow[]) => new Map(rows.map((r) => [r.key, r.value]))
  const merged = ownKeys(byKey(base), byKey(mine), byKey(theirs))
  return [...merged].map(([k, value]) => ({ key: k, value })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}
