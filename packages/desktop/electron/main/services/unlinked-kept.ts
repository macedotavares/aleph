// A page's Unlinked mentions, kept in their order as the writes come
// (EA15b part 10, E88, docs/plans/ea15-the-budgets.md).
//
// A page's Unlinked mentions are every row whose text says one of the
// page's names, with no link to it, newest edit first: a full-text search
// no index orders. Read whole at each ask, the catalogue's page at 500k
// blocks (32,562 mentions) cost 140 ms on the main process, at its open, at
// each window of the list, and at every pause in the writes while the page
// was open. A page whose names the index matches in more than 500 rows
// (`LIST_FIRST_WINDOW`) is read once on the search thread
// (`search-runs.ts`), light, then kept here. Each change set moves the rows
// it names in `blocks` and `places`: their entries leave, and they are read
// again by the list's own query, the index asked of each by its row
// (`readUnlinked`), and placed by a binary search. A row's text, kind,
// places, last edit and trash are all a row's own, so a write that changes
// one names the row. A change to the definitions, a change past 2,000 ids,
// or the page's names changed lets its list go, and its next ask reads it
// again.
//
// `unlinked-kept.test.ts` holds each kept list to a whole read after every
// write of the writer's walk, with its read answered at once and late.

import { LIST_FIRST_WINDOW, type ChangeSet, present } from '@aleph/shared'
import type { Ctx, UnlinkedPort } from './context.js'
import { denser } from './newest-walk.js'
import { compareUnlinked, readUnlinked, unlinkedRule, type UnlinkedEntry, type UnlinkedRule } from './unlinked-mentions.js'

/** Pages kept at most: each change set tests its rows against every one. */
const KEPT_PAGES = 4

/** Entries kept across every page, at most: about 100 bytes each, so 50 MB at most. */
const KEPT_ENTRIES = 500_000

/** The rows a change set moves in a page's list, at most: past them, the list is let go and read again at its next ask. */
const MOVED_ROWS = 2_000

/** Entries moved one by one: past them, the list is rebuilt in one pass. */
const SPLICED = 16

/** What a change set names that a kept list of unlinked mentions reads. */
export type UnlinkedChanges = Pick<ChangeSet, 'blocks' | 'places' | 'globals' | 'all'>

/** A page's unlinked mentions in their order, as columns: what the search thread answers, sent between threads. */
export interface UnlinkedColumns {
  places: string[]
  blocks: string[]
  at: number[]
}

/** A page's unlinked mentions read whole by `rule`, as columns: what the search thread runs. */
export function unlinkedColumns(ctx: Ctx, pageId: string, rule: UnlinkedRule): UnlinkedColumns {
  const entries = readUnlinked(ctx, pageId, rule)
  return { places: entries.map((e) => e.place), blocks: entries.map((e) => e.block), at: entries.map((e) => e.at) }
}

function entriesOf(columns: UnlinkedColumns): UnlinkedEntry[] {
  return columns.places.map((place, i) => ({ place, block: present(columns.blocks[i]), at: present(columns.at[i]) }))
}

interface Kept {
  /** The rule the list was read by: the page's names then. */
  rule: UnlinkedRule
  entries: UnlinkedEntry[]
  /** How many entries each block has in the list: one a place. */
  perBlock: Map<string, number>
  /** The entries' places, made at the first ask after a move. */
  places: string[] | null
  asked: number
}

/** A read out, and the ids the writes touched since it began. */
interface Build {
  rule: UnlinkedRule
  since: Set<string>
  /** A write let the list go while it ran: it reads again. */
  again: boolean
  done: Promise<boolean>
}

export class UnlinkedKeeper implements UnlinkedPort {
  private readonly kept = new Map<string, Kept>()
  private readonly builds = new Map<string, Build>()
  /** One more each time the index is built again, which drops the reads out. */
  private generation = 0
  private clock = 0
  private readonly build: ((pageId: string, rule: UnlinkedRule) => Promise<UnlinkedColumns | null>) | null
  private readonly from: number
  /** Resolved once the large write that holds the thread's reads back has ended; null with none running. */
  private held: Promise<void> | null = null
  private unheld: (() => void) | null = null

  /**
   * `build`: where a whole read goes, the search thread; without it, here.
   * `from`: the rows the index matches past which a page's list is kept; a
   * lighter page is read whole at each read (a test keeps every page).
   */
  constructor({ build = null, from = LIST_FIRST_WINDOW }: { build?: ((pageId: string, rule: UnlinkedRule) => Promise<UnlinkedColumns | null>) | null; from?: number } = {}) {
    this.build = build
    this.from = from
  }

  /** As `ListKeeper.hold`: no read starts on the search thread until a large write of your own ends. */
  hold(): void {
    if (this.held !== null) return
    this.held = new Promise((resolve) => (this.unheld = resolve))
  }

  unhold(): void {
    const go = this.unheld
    this.held = null
    this.unheld = null
    go?.()
  }

  /** The page's unlinked mentions, kept, in their order as they are now; null when none are kept. */
  keptOf(pageId: string): readonly UnlinkedEntry[] | null {
    const kept = this.kept.get(pageId)
    if (kept === undefined) return null
    kept.asked = ++this.clock
    return kept.entries
  }

  /** The places of the page's kept unlinked mentions, in their order; null when none are kept. */
  placesOf(pageId: string): readonly string[] | null {
    const kept = this.kept.get(pageId)
    if (kept === undefined) return null
    kept.asked = ++this.clock
    kept.places ??= kept.entries.map((e) => e.place)
    return kept.places
  }

  /**
   * The page's unlinked mentions read and kept, when the index matches its
   * names in enough rows and they aren't kept already; true when they are
   * kept, false for a page too light to keep, one that lists none, or one
   * the read couldn't keep, which a read reads whole.
   */
  async ready(ctx: Ctx, pageId: string): Promise<boolean> {
    for (let tries = 0; tries < 3; tries++) {
      if (this.kept.has(pageId)) return true
      const out = this.builds.get(pageId)
      if (out !== undefined) {
        await out.done
        continue
      }
      const rule = unlinkedRule(ctx, pageId)
      if (rule === null) return false
      if (this.from > 0 && !denser(ctx.db, rule.query, this.from)) return false
      if (!(await this.read(ctx, pageId, rule))) return false
    }
    return false
  }

  /** What a change set's writes changed: each kept page's rows it named moved, or the page's list let go. */
  take(ctx: Ctx, changes: UnlinkedChanges): void {
    if (changes.all === true) {
      this.clear()
      return
    }
    if (this.kept.size === 0 && this.builds.size === 0) return
    // A row that becomes a field's definition leaves every list, named by
    // no write of its own.
    if (changes.globals.includes('definitions')) {
      this.kept.clear()
      for (const build of this.builds.values()) build.again = true
      return
    }
    const touched = new Set<string>([...changes.blocks, ...changes.places])
    if (touched.size === 0) return
    // The page named: its names may have changed, and with them its rule.
    const renamed = (pageId: string, rule: UnlinkedRule): boolean => {
      if (!touched.has(pageId)) return false
      return unlinkedRule(ctx, pageId)?.query !== rule.query
    }
    for (const [pageId, kept] of [...this.kept]) {
      if (touched.size > MOVED_ROWS || renamed(pageId, kept.rule)) this.kept.delete(pageId)
      else this.move(ctx, pageId, kept, touched)
    }
    for (const [pageId, build] of this.builds) {
      for (const id of touched) build.since.add(id)
      if (touched.size > MOVED_ROWS || renamed(pageId, build.rule)) build.again = true
    }
  }

  /** Nothing kept: the index was built again. A read out answers nothing. */
  clear(): void {
    this.generation++
    this.kept.clear()
    this.builds.clear()
  }

  /** Reads the page's unlinked mentions whole by `rule` and keeps them; false when it can't. */
  private read(ctx: Ctx, pageId: string, first: UnlinkedRule): Promise<boolean> {
    const generation = this.generation
    const build: Build = { rule: first, since: new Set(), again: false, done: Promise.resolve(false) }
    // Out before it starts: a read made here ends before its first await.
    this.builds.set(pageId, build)
    build.done = (async () => {
      try {
        for (let tries = 0; tries < 3; tries++) {
          // A read on the thread waits for a large write to end (`hold`).
          while (this.build !== null && this.held !== null) await this.held
          if (generation !== this.generation) return false
          if (tries > 0) {
            const rule = unlinkedRule(ctx, pageId)
            if (rule === null) return false
            build.rule = rule
          }
          build.again = false
          build.since.clear()
          const columns = this.build === null ? null : await this.build(pageId, build.rule)
          if (generation !== this.generation) return false
          if (build.again) continue
          const entries = columns === null ? readUnlinked(ctx, pageId, build.rule) : entriesOf(columns)
          const kept: Kept = { rule: build.rule, entries, perBlock: new Map(), places: null, asked: ++this.clock }
          for (const e of entries) kept.perBlock.set(e.block, (kept.perBlock.get(e.block) ?? 0) + 1)
          this.kept.set(pageId, kept)
          // The writes made while it ran, which its read may have missed.
          if (columns !== null && build.since.size > 0) {
            if (build.since.size > MOVED_ROWS) {
              this.kept.delete(pageId)
              continue
            }
            this.move(ctx, pageId, kept, build.since)
            if (!this.kept.has(pageId)) continue
          }
          this.evict()
          return true
        }
        return false
      } finally {
        if (this.builds.get(pageId) === build) this.builds.delete(pageId)
      }
    })()
    return build.done
  }

  /** The page's entries of the blocks among `touched` read again and placed, as many as are listed now. */
  private move(ctx: Ctx, pageId: string, kept: Kept, touched: ReadonlySet<string>): void {
    const ids = [...touched]
    let leaving = 0
    for (const id of ids) leaving += kept.perBlock.get(id) ?? 0
    const coming = readUnlinked(ctx, pageId, kept.rule, ids)
    if (leaving === 0 && coming.length === 0) return
    if (leaving + coming.length > MOVED_ROWS) {
      this.kept.delete(pageId)
      return
    }
    kept.places = null
    // Out of their places: one by one, or in one pass.
    if (leaving > 0) {
      const out = new Set(ids.filter((id) => kept.perBlock.has(id)))
      if (leaving <= SPLICED) {
        for (let i = kept.entries.length - 1; i >= 0 && leaving > 0; i--) {
          if (out.has(present(kept.entries[i]).block)) {
            kept.entries.splice(i, 1)
            leaving--
          }
        }
      } else {
        kept.entries = kept.entries.filter((e) => !out.has(e.block))
      }
      for (const id of out) kept.perBlock.delete(id)
    }
    if (coming.length === 0) return
    // Into theirs, by a binary search each.
    const placed = coming.map((entry) => ({ entry, at: indexFor(kept.entries, entry) }))
    if (placed.length <= SPLICED) {
      // Each insert moves the places after it: the last place first.
      placed.sort((a, b) => b.at - a.at || compareUnlinked(b.entry, a.entry))
      for (const { entry, at } of placed) kept.entries.splice(at, 0, entry)
    } else {
      placed.sort((a, b) => a.at - b.at || compareUnlinked(a.entry, b.entry))
      const merged: UnlinkedEntry[] = []
      let next = 0
      for (let i = 0; i <= kept.entries.length; i++) {
        while (next < placed.length && present(placed[next]).at === i) merged.push(present(placed[next++]).entry)
        if (i < kept.entries.length) merged.push(present(kept.entries[i]))
      }
      kept.entries = merged
    }
    for (const { entry } of placed) kept.perBlock.set(entry.block, (kept.perBlock.get(entry.block) ?? 0) + 1)
  }

  /** The pages asked least lately go, past the pages and entries kept. */
  private evict(): void {
    let entries = 0
    for (const kept of this.kept.values()) entries += kept.entries.length
    const byAge = [...this.kept].sort((a, b) => a[1].asked - b[1].asked)
    for (const [pageId, kept] of byAge) {
      if (entries <= KEPT_ENTRIES && this.kept.size <= KEPT_PAGES) break
      if (this.kept.size === 1) break
      this.kept.delete(pageId)
      entries -= kept.entries.length
    }
  }
}

/** Where `entry` goes: past every entry that comes before it. */
function indexFor(entries: readonly UnlinkedEntry[], entry: UnlinkedEntry): number {
  let lo = 0
  let hi = entries.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (compareUnlinked(present(entries[mid]), entry) < 0) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The pages' unlinked mentions kept, those the index matches in enough rows, before a read of them: nothing without a keeper. */
export async function unlinkedReady(ctx: Ctx, pageIds: readonly string[]): Promise<void> {
  const unlinked = ctx.unlinked
  if (unlinked === undefined) return
  for (const id of new Set(pageIds)) await unlinked.ready(ctx, id)
}
