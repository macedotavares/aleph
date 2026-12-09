// What the kept holders (`holders-kept.ts`, EA15b part 9) and the kept
// unlinked mentions (`unlinked-kept.ts`, EA15b part 10) do alike: a block's
// list, too heavy to read whole at each window, read once (on the search
// thread where there is one) and kept in its order as the writes come. Each
// change set moves the entries of the blocks it names: they leave their
// places, are read again, and each goes back by a binary search. A list
// moved past 2,000 entries is let go, and its next ask reads it again. The
// lists asked least lately go past the keeper's bounds. A large write of your
// own holds the thread's reads back (`WriteHold`).
//
// A keeper says what is its own: when a block is heavy enough to keep, how a
// list is read whole and read again for some blocks, how its entries are
// ordered, and what lets a list go beside a move too large.

import { present } from '@aleph/shared'
import type { Ctx } from './context.js'
import { WriteHold } from './write-hold.js'

/** Lists kept at most: each change set tests its blocks against every one. */
const KEPT_LISTS = 4

/**
 * Entries kept across every list, at most: a holder's is about 150 bytes, an
 * unlinked mention's about 100, so 75 MB at most, within EA15c's heap line.
 */
const KEPT_ENTRIES = 500_000

/** The entries a change set moves in a list, at most: past them, the list is let go and read again at its next ask. */
const MOVED_ENTRIES = 2_000

/** Entries moved one by one: past them, the list is rebuilt in one pass. */
const SPLICED = 16

/** A list kept, in its order. */
export interface KeptList<E> {
  entries: E[]
  /** How many entries each block has in the list. */
  per: Map<string, number>
  asked: number
}

/** A read out, and the ids the writes touched since it began. */
export interface KeptBuild {
  since: Set<string>
  /** A write let the list go while it ran: it reads again. */
  again: boolean
  done: Promise<boolean>
}

/**
 * The lists a keeper holds. `Key` names the entry's block, the id a change
 * set names; `C` is a whole read as the search thread answers it.
 */
export abstract class KeptEntries<Key extends string, E extends Record<Key, string>, C, K extends KeptList<E>, B extends KeptBuild> {
  protected readonly kept = new Map<string, K>()
  private readonly builds = new Map<string, B>()
  /** One more each time the index is built again, which drops the reads out. */
  private generation = 0
  private clock = 0
  /** Holds the thread's reads back while a large write of your own runs. */
  private readonly gate = new WriteHold()

  /**
   * `key`: the entry's block. `compare`: the list's order. `thread`: the
   * whole read on the search thread; without it, here.
   */
  protected constructor(
    private readonly key: Key,
    private readonly compare: (a: E, b: E) => number,
    private readonly thread: ((id: string, build: B) => Promise<C | null>) | null,
  ) {}

  /** A read out for the list of `id`, when it is heavy enough to keep; null for one read whole at each ask. */
  protected abstract heavy(ctx: Ctx, id: string): B | null

  /** The list of `id` read whole here. */
  protected abstract readHere(ctx: Ctx, id: string, build: B): E[]

  /** The entries of a whole read on the thread. */
  protected abstract entriesOf(columns: C): E[]

  /** The list kept from a read's entries, its counts still to make. */
  protected abstract made(build: B, entries: E[], asked: number): K

  /** The list's entries of the blocks among `ids`, as they are now. */
  protected abstract among(ctx: Ctx, id: string, kept: K, ids: string[]): E[]

  /** A read that runs again readies itself: false when the list can no longer be kept. */
  protected restart(_ctx: Ctx, _id: string, _build: B): boolean {
    return true
  }

  /** A kept list's entries moved: what the keeper made of them goes. */
  protected moved(_kept: K): void {
    // A keeper that makes nothing of its entries has nothing to drop.
  }

  /** No whole read starts on the search thread until a large write of your own ends (`WriteHold`). */
  hold(): void {
    this.gate.hold()
  }

  unhold(): void {
    this.gate.unhold()
  }

  /** The list of `id`, kept, its ask counted; undefined when none is kept. */
  protected asked(id: string): K | undefined {
    const kept = this.kept.get(id)
    if (kept !== undefined) kept.asked = ++this.clock
    return kept
  }

  /** The list of `id`, kept, in its order as it is now; null when none is kept. */
  keptOf(id: string): readonly E[] | null {
    return this.asked(id)?.entries ?? null
  }

  /**
   * The list of `id` read and kept, when it is heavy enough and isn't kept
   * already; true when it is kept, false for a list too light to keep or one
   * the read couldn't keep, which a read reads whole.
   */
  async ready(ctx: Ctx, id: string): Promise<boolean> {
    for (let tries = 0; tries < 3; tries++) {
      if (this.kept.has(id)) return true
      const out = this.builds.get(id)
      if (out !== undefined) {
        await out.done
        continue
      }
      const build = this.heavy(ctx, id)
      if (build === null) return false
      if (!(await this.read(ctx, id, build))) return false
    }
    return false
  }

  /** Nothing kept: the index was built again. A read out answers nothing. */
  clear(): void {
    this.generation++
    this.kept.clear()
    this.builds.clear()
  }

  /** True when a change set leaves nothing to move: the index was built again, which lets everything go, or nothing is kept or out. */
  protected nothingToMove(changes: { all?: boolean }): boolean {
    if (changes.all === true) {
      this.clear()
      return true
    }
    return this.kept.size === 0 && this.builds.size === 0
  }

  /** Every list let go, and every read out reads again: a write changed what every list reads. */
  protected dropAll(): void {
    this.kept.clear()
    for (const build of this.builds.values()) build.again = true
  }

  /**
   * The entries of the blocks among `touched` moved in each kept list, or the
   * list let go, past the entries a change set moves or when `gone` says so;
   * each read out notes them, and reads again likewise.
   */
  protected moveAll(ctx: Ctx, touched: ReadonlySet<string>, gone: (id: string, list: K | B) => boolean): void {
    for (const [id, kept] of [...this.kept]) {
      if (touched.size > MOVED_ENTRIES || gone(id, kept)) this.kept.delete(id)
      else this.move(ctx, id, kept, touched)
    }
    for (const [id, build] of this.builds) {
      for (const touchedId of touched) build.since.add(touchedId)
      if (touched.size > MOVED_ENTRIES || gone(id, build)) build.again = true
    }
  }

  /** Reads the list of `id` whole and keeps it; false when it can't. */
  private read(ctx: Ctx, id: string, build: B): Promise<boolean> {
    const generation = this.generation
    // Out before it starts: a read made here ends before its first await.
    this.builds.set(id, build)
    build.done = (async () => {
      try {
        for (let tries = 0; tries < 3; tries++) {
          // A read on the thread waits for a large write to end (`hold`).
          while (this.thread !== null && this.gate.waiting !== null) await this.gate.waiting
          if (this.stale(generation) || !this.begin(ctx, id, build, tries)) return false
          const columns = this.thread === null ? null : await this.thread(id, build)
          if (this.stale(generation)) return false
          if (this.keep(ctx, id, build, columns)) return true
        }
        return false
      } finally {
        if (this.builds.get(id) === build) this.builds.delete(id)
      }
    })()
    return build.done
  }

  /** The index was built again since `generation`: what a read found then answers nothing. */
  private stale(generation: number): boolean {
    return generation !== this.generation
  }

  /** A read's try begins, the writes it notes from none; false when the list can no longer be kept. */
  private begin(ctx: Ctx, id: string, build: B, tries: number): boolean {
    if (tries > 0 && !this.restart(ctx, id, build)) return false
    build.again = false
    build.since.clear()
    return true
  }

  /** Keeps what a read found, with the writes made while it ran moved in; false when it must read again. */
  private keep(ctx: Ctx, id: string, build: B, columns: C | null): boolean {
    // A write let the list go while it ran.
    if (build.again) return false
    const kept = this.made(build, columns === null ? this.readHere(ctx, id, build) : this.entriesOf(columns), ++this.clock)
    const key = this.key
    for (const e of kept.entries) kept.per.set(e[key], (kept.per.get(e[key]) ?? 0) + 1)
    this.kept.set(id, kept)
    // The writes made while it ran, which its read may have missed.
    if (columns !== null && build.since.size > 0) {
      if (build.since.size > MOVED_ENTRIES) {
        this.kept.delete(id)
        return false
      }
      this.move(ctx, id, kept, build.since)
      if (!this.kept.has(id)) return false
    }
    this.evict()
    return true
  }

  /** The list's entries of the blocks among `touched` read again and placed, as many as it lists now. */
  private move(ctx: Ctx, id: string, kept: K, touched: ReadonlySet<string>): void {
    if (touched.size === 0) return
    const ids = [...touched]
    let leaving = 0
    for (const touchedId of ids) leaving += kept.per.get(touchedId) ?? 0
    const coming = this.among(ctx, id, kept, ids)
    if (leaving === 0 && coming.length === 0) return
    if (leaving + coming.length > MOVED_ENTRIES) {
      this.kept.delete(id)
      return
    }
    this.moved(kept)
    if (leaving > 0) this.takeOut(kept, ids, leaving)
    if (coming.length > 0) this.placeIn(kept, coming)
  }

  /** The entries of the blocks among `ids` out of their places, `leaving` of them: one by one, or in one pass. */
  private takeOut(kept: K, ids: readonly string[], leaving: number): void {
    const key = this.key
    const out = new Set(ids.filter((touchedId) => kept.per.has(touchedId)))
    if (leaving <= SPLICED) {
      for (let i = kept.entries.length - 1; i >= 0 && leaving > 0; i--) {
        if (out.has(present(kept.entries[i])[key])) {
          kept.entries.splice(i, 1)
          leaving--
        }
      }
    } else {
      kept.entries = kept.entries.filter((e) => !out.has(e[key]))
    }
    for (const outId of out) kept.per.delete(outId)
  }

  /** The entries `coming` into their places, by a binary search each. */
  private placeIn(kept: K, coming: readonly E[]): void {
    const key = this.key
    const compare = this.compare
    const placed = coming.map((entry) => ({ entry, at: indexFor(kept.entries, entry, compare) }))
    if (placed.length <= SPLICED) {
      // Each insert moves the places after it: the last place first.
      placed.sort((a, b) => b.at - a.at || compare(b.entry, a.entry))
      for (const { entry, at } of placed) kept.entries.splice(at, 0, entry)
    } else {
      placed.sort((a, b) => a.at - b.at || compare(a.entry, b.entry))
      const merged: E[] = []
      let next = 0
      for (let i = 0; i <= kept.entries.length; i++) {
        while (next < placed.length && present(placed[next]).at === i) merged.push(present(placed[next++]).entry)
        if (i < kept.entries.length) merged.push(present(kept.entries[i]))
      }
      kept.entries = merged
    }
    for (const { entry } of placed) kept.per.set(entry[key], (kept.per.get(entry[key]) ?? 0) + 1)
  }

  /** The lists asked least lately go, past the lists and entries kept. */
  private evict(): void {
    let entries = 0
    for (const kept of this.kept.values()) entries += kept.entries.length
    const byAge = [...this.kept].sort((a, b) => a[1].asked - b[1].asked)
    for (const [id, kept] of byAge) {
      if (entries <= KEPT_ENTRIES && this.kept.size <= KEPT_LISTS) break
      if (this.kept.size === 1) break
      this.kept.delete(id)
      entries -= kept.entries.length
    }
  }
}

/** Where `entry` goes: past every entry that comes before it. */
function indexFor<E>(entries: readonly E[], entry: E, compare: (a: E, b: E) => number): number {
  let lo = 0
  let hi = entries.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (compare(present(entries[mid]), entry) < 0) lo = mid + 1
    else hi = mid
  }
  return lo
}
