// The lists a take left waiting for a block another import brings, and the
// blocks they wait for (backlog #111, docs/plans/waiting-entries.md): each take
// reads the lists again, and the translator keeps the blocks' entries in them.
// Kept in the store's meta, so a restart forgets neither.

import { present } from '@aleph/shared'
import type { BucketStore } from './store.js'

/** The store's meta key that keeps them. */
const WAITING_META = 'waiting'

export interface Waiting {
  /** The lists, by parent. */
  readonly lists: ReadonlySet<string>
  /** The blocks their entries name, which the index doesn't hold yet. */
  readonly blocks: ReadonlySet<string>
}

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((e): e is string => typeof e === 'string') : [])

/** What the store keeps: nothing waits when it keeps nothing readable. */
export function readWaiting(store: BucketStore): Waiting {
  const raw = store.meta(WAITING_META)
  if (raw === null) return { lists: new Set(), blocks: new Set() }
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return { lists: new Set(), blocks: new Set() }
    return { lists: new Set(strings('lists' in v ? v.lists : null)), blocks: new Set(strings('blocks' in v ? v.blocks : null)) }
  } catch (err) {
    // why: a key this build can't read waits for nothing; the next take writes it again.
    console.warn('[document] the lists waiting for a block could not be read:', err)
    return { lists: new Set(), blocks: new Set() }
  }
}

/** What a take left waiting (`Applied.waiting`, `Applied.awaited`), kept in the store and returned. */
export function keepWaiting(store: BucketStore, applied: { readonly waiting: readonly string[]; readonly awaited: readonly string[] }): Waiting {
  const lists = new Set(applied.waiting)
  const blocks = new Set(applied.awaited)
  store.setMeta(WAITING_META, lists.size === 0 && blocks.size === 0 ? null : JSON.stringify({ lists: [...lists], blocks: [...blocks] }))
  return { lists, blocks }
}

/**
 * `target` with each item of `cur` that `waits` and `target` lacks, after the item it follows in `cur`, or first: what
 * the index writes without, kept where the document has it (#111's list entries, #2128's values). Two items are one
 * when `key` gives both the same string.
 */
export function waitingInPlace<T>(cur: readonly T[], target: readonly T[], key: (item: T) => string, waits: (item: T) => boolean): T[] {
  const out = [...target]
  const has = new Set(out.map(key))
  cur.forEach((e, i) => {
    if (has.has(key(e)) || !waits(e)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((o) => key(o) === key(present(cur[j])))
      if (k !== -1) {
        at = k + 1
        break
      }
    }
    out.splice(at, 0, e)
    has.add(key(e))
  })
  return out
}
