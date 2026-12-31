// The values a take left waiting for their block (backlog #2128, docs/plans/value-waits-for-its-node.md): a holder's
// record came naming a block the index doesn't hold and the document never held, whose record is on its way in another
// bucket. The index leaves the value out until the block comes. The translator keeps it in the holder's record
// meanwhile (`withWaitingValues`), and the take that names the block reads the holder again. Kept in the store's meta,
// so a restart and a rebuilt index forget none. A block the document deleted for good still leaves every field
// (EA15b part 7, `deletedIn`).

import type { DocumentField, DocumentValue } from '@aleph/shared'
import type { BlockRecord } from './reader.js'
import type { BucketStore } from './store.js'
import { waitingInPlace } from './waiting.js'

/** The store's meta key that keeps them. */
const VALUES_META = 'waitingValues'

/** Each holder whose values wait, to the blocks they wait for. */
export type WaitingValues = ReadonlyMap<string, readonly string[]>

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((e): e is string => typeof e === 'string') : [])

/** What the store keeps: nothing waits when it keeps nothing readable. */
export function readWaitingValues(store: Pick<BucketStore, 'meta'>): Map<string, string[]> {
  const raw = store.meta(VALUES_META)
  if (raw === null) return new Map()
  try {
    const v: unknown = JSON.parse(raw)
    if (!Array.isArray(v)) return new Map()
    return new Map(v.filter((e): e is [string, unknown] => Array.isArray(e) && typeof e[0] === 'string').map(([holder, refs]) => [holder, strings(refs)]))
  } catch (err) {
    // why: a key this build can't read waits for nothing; the next take that leaves a value waiting writes it again.
    console.warn('[document] the values waiting for their block could not be read:', err)
    return new Map()
  }
}

/** The holders in `waits` that wait for one of `ids`. */
export function holdersAwaiting(waits: WaitingValues, ids: ReadonlySet<string>): string[] {
  if (waits.size === 0) return []
  return [...waits].filter(([, refs]) => refs.some((r) => ids.has(r))).map(([holder]) => holder)
}

/** Each holder in `read` waits for what `late` names of it now, and no more; the others as they were. Written only when it changed. */
export function noteWaitingValues(store: Pick<BucketStore, 'meta' | 'setMeta'>, read: Iterable<string>, late: WaitingValues): Map<string, string[]> {
  const was = readWaitingValues(store)
  const now = new Map(was)
  for (const holder of read) now.delete(holder)
  for (const [holder, refs] of late) now.set(holder, [...new Set(refs)])
  const alike = now.size === was.size && [...now].every(([holder, refs]) => (was.get(holder) ?? []).join('\n') === refs.join('\n'))
  if (!alike) store.setMeta(VALUES_META, now.size === 0 ? null : JSON.stringify([...now]))
  return now
}

const valueKey = (v: DocumentValue): string => (typeof v === 'string' ? `text:${v}` : `ref:${v.ref}`)
const fieldOrder = (r: BlockRecord): string[] => [...r.fields].sort(([, x], [, y]) => x.o - y.o).map(([k]) => k)

/**
 * `index`, a holder's record as the index reads it, with each value of its record in the document (`doc()`) that names
 * one of `refs` and a block the index doesn't hold (`held`): after the value it follows in the document's field, or
 * first, and a field the index lacks at its place among the fields, which are numbered again in that order. The index
 * writes the holder without them, so a write of the holder here would otherwise take them out of every computer.
 * `index` itself when none waits.
 */
export function withWaitingValues(
  index: BlockRecord | null,
  refs: readonly string[] | undefined,
  doc: () => BlockRecord | null,
  held: (id: string) => boolean,
): BlockRecord | null {
  if (index === null || refs === undefined || refs.length === 0) return index
  const record = doc()
  if (record === null) return index
  const waits = (v: DocumentValue) => typeof v !== 'string' && refs.includes(v.ref) && !held(v.ref)
  const waitsIn = (field: string) => (record.fields.get(field)?.v ?? []).some(waits)
  if (!fieldOrder(record).some(waitsIn)) return index
  const fields = new Map<string, DocumentField>()
  waitingInPlace(fieldOrder(record), fieldOrder(index), (k) => k, waitsIn).forEach((field, o) => {
    fields.set(field, { v: waitingInPlace(record.fields.get(field)?.v ?? [], index.fields.get(field)?.v ?? [], valueKey, waits), o })
  })
  return { ...index, fields }
}
