// A document's child list written into the index's places (`applier.ts`, EA13b; D1 of
// docs/plans/shared-node.md): the places at the list's start and its end that read alike
// stay, and the ones between are written, each keeping its id, at keys between their
// neighbours. A place the list doesn't show (a year, month or day the files leave out, a
// row in the Trash) stands where it is, and the keys stop short of it.
//
// What a place does when it comes into a list or leaves it is each document's own
// (`ListRules`): the workspace's index makes a place and deletes one
// (`workspace-lists.ts`); a shared node's makes a row as a gesture makes it, keeps a
// place's id when its row moves between two lists, and sends a row that left the node to
// the Trash (`../sharing/translate.ts`).

import { generateNKeysBetween, present, type DocumentEntry } from '@aleph/shared'

/** A place under a parent, as the list's write reads it. */
export interface PlaceRow {
  id: string
  block_id: string
  position: string
  is_reference: number
}

/** What one list's write adds to the take's account: the blocks that came or went, the calendar blocks kept, the blocks waited for. */
export interface ListInto {
  placed: Set<string>
  stays: Set<string>
  awaited: Set<string>
}

/** One list as its rules read it for the write. */
export interface ListRead {
  /** The parent's id as the places name it: null for the roots. */
  pid: string | null
  /** The document's list, as the index will hold it. */
  target: readonly DocumentEntry[]
  /** The index's list in the document's form. */
  visible: readonly DocumentEntry[]
  /** Every place under the parent, the ones `visible` leaves out too. */
  rows: readonly PlaceRow[]
  /** Blocks whose place stays though the target leaves them out. */
  stays: ReadonlySet<string>
  /** Whether an entry of the document's list waits for its block (#111). */
  waiting: boolean
}

/** What a document's places do that is its own: the workspace's (`WorkspaceLists`) or a shared node's. */
export interface ListRules {
  /** Before a take's lists are written: the parents it names, in the order they are written. */
  begin(lists: Iterable<string>): string[]
  /** `parent`'s list read for its write, or what it comes to with none. */
  read(parent: string, entries: readonly DocumentEntry[], into: ListInto): ListRead | 'same' | 'waiting'
  /** A place the list lets go. */
  leave(row: PlaceRow): void
  /** A block that comes into the list at `position`: `had` is a place under the parent the list didn't show. */
  arrive(pid: string | null, entry: DocumentEntry, position: string, had: PlaceRow | undefined, now: number): void
  /** A place the list keeps, at `position`, marked a reference or not. */
  keep(row: PlaceRow, position: string, ref: number): void
  /** Every entry written again with new keys: neighbours out of order leave no key between them. */
  whole(read: ListRead, byBlock: ReadonlyMap<string, PlaceRow>, now: number): void
  /** After a list is written. */
  after(parent: string): void
  /** After every list of the take is written. */
  end(): void
}

const alike = (x: DocumentEntry, y: DocumentEntry): boolean => x.b === y.b && (x.r ?? 0) === (y.r ?? 0)

/** Where the stretch that differs lies: the entries before it and after it read alike, and the keys it takes lie between `lo` and `hi`. */
interface Stretch {
  start: number
  end: number
  lo: string | null
  hi: string | null
}

function stretchOf({ visible, target, rows }: ListRead, byBlock: ReadonlyMap<string, PlaceRow>): Stretch {
  let start = 0
  let end = 0
  while (start < visible.length && start < target.length && alike(present(visible[start]), present(target[start]))) start++
  while (
    end < visible.length - start &&
    end < target.length - start &&
    alike(present(visible[visible.length - 1 - end]), present(target[target.length - 1 - end]))
  )
    end++
  const lo = start > 0 ? present(byBlock.get(present(visible[start - 1]).b)).position : null
  let hi = end > 0 ? present(byBlock.get(present(visible[visible.length - end]).b)).position : null
  // A place the document's list leaves out, between the two: the keys stop short of it.
  const shown = new Set(visible.map((e) => e.b))
  for (const r of rows) {
    if (shown.has(r.block_id) || (lo !== null && r.position <= lo)) continue
    if (hi === null || r.position < hi) hi = r.position
  }
  return { start, end, lo, hi }
}

/** A list's places brought to `read.target`: the stretch that differs is written, by `rules`, at keys between its neighbours. */
export function writePlaces(rules: ListRules, read: ListRead, now: number): 'written' | 'waiting' {
  const { visible, target, stays } = read
  const done = read.waiting ? 'waiting' : 'written'
  const byBlock = new Map(read.rows.map((r) => [r.block_id, r]))
  const { start, end, lo, hi } = stretchOf(read, byBlock)
  const shown = new Set(visible.map((e) => e.b))
  const middle = target.slice(start, target.length - end)
  const keep = new Set([...target.map((e) => e.b), ...stays])
  for (const e of visible.slice(start, visible.length - end)) if (!keep.has(e.b)) rules.leave(present(byBlock.get(e.b)))
  let keys: string[]
  try {
    keys = generateNKeysBetween(lo, hi, middle.length)
  } catch {
    // why: neighbours the index holds out of order have no keys between them; the whole list is written again, which gives every row a fresh key.
    rules.whole(read, byBlock, now)
    return done
  }
  middle.forEach((e, i) => {
    const had = byBlock.get(e.b)
    const position = present(keys[i])
    if (had !== undefined && shown.has(e.b)) rules.keep(had, position, e.r === 1 ? 1 : 0)
    else rules.arrive(read.pid, e, position, had, now)
  })
  return done
}
