// A node's holders, as References and its named sections list them, kept
// sorted as the writes come (EA15b part 9, E39,
// docs/plans/ea15-the-budgets.md).
//
// A window of "Appears as" or of a named section needs the node's holders in
// References' order (the field's name, the holder's newest edit first),
// which no index gives: a holder's last edit lives in `blocks`. Read whole
// at each window, a node 56,484 values name cost 0.65 s a call at 500k
// blocks, and End on its page swept the window through the list in eight
// calls. A node from 500 direct values (`LIST_FIRST_WINDOW`) is read once,
// light, and sorted on the search thread where there is one
// (`search-runs.ts`), then kept here. Each change set moves the holders it
// touched (`take`): their entries leave, and the holders are read again
// starting from each one (`holdersAmong`, 0.02 ms a holder at any size) and
// placed by a binary search. A change to a definition or to a tag's
// settings, a value block that comes to mention the node, or a change past
// 2,000 ids lets the node's list go, and its next ask sorts it again. The
// holders the edit's end names as followers move nothing (their entries'
// order and sections stay as they were).
//
// `holders-kept.test.ts` holds each kept list to a whole read after every
// write of the writer's walk, with its sort answered at once and late.

import { LIST_FIRST_WINDOW, type ChangeSet, present } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx, HolderEntry, HoldersPort } from './context.js'
import { compareHolders, holdersAmong, readHolders } from './holders.js'

/** Nodes kept at most: each change set tests its holders against every one. */
const KEPT_NODES = 4

/** Entries kept across every node, at most: about 150 bytes each, so 75 MB at most, within EA15c's heap line. */
const KEPT_ENTRIES = 500_000

/** The holders a change set moves in a node's list, at most: past them, the list is let go and sorted again at its next ask. */
const MOVED_HOLDERS = 2_000

/** Entries moved one by one: past them, the list is rebuilt in one pass. */
const SPLICED = 16

/** What a change set names that a kept list of holders reads. */
export type HolderChanges = Pick<ChangeSet, 'blocks' | 'tags' | 'fields' | 'places' | 'refs' | 'globals' | 'all'>

/** A node's holders in References' order, as columns: what the search thread answers, sent between threads. */
export interface HolderColumns {
  keys: string[]
  propertyIds: Array<string | null>
  holders: string[]
  values: string[]
  at: number[]
  direct: number[]
  sections: Array<string | null>
}

/** A node's holders read whole, as columns: what the search thread runs. */
export function holderColumns(ctx: Ctx, nodeId: string): HolderColumns {
  const entries = readHolders(ctx, nodeId)
  return {
    keys: entries.map((e) => e.key),
    propertyIds: entries.map((e) => e.propertyId),
    holders: entries.map((e) => e.holder),
    values: entries.map((e) => e.value),
    at: entries.map((e) => e.at),
    direct: entries.map((e) => (e.direct ? 1 : 0)),
    sections: entries.map((e) => e.section),
  }
}

function entriesOf(columns: HolderColumns): HolderEntry[] {
  return columns.holders.map((holder, i) => ({
    key: present(columns.keys[i]),
    propertyId: columns.propertyIds[i] ?? null,
    holder,
    value: present(columns.values[i]),
    at: present(columns.at[i]),
    direct: columns.direct[i] === 1,
    section: columns.sections[i] ?? null,
  }))
}

interface Kept {
  entries: HolderEntry[]
  /** How many entries each holder has in the list. */
  perHolder: Map<string, number>
  asked: number
}

/** A sort out, and the ids the writes touched since it began. */
interface Build {
  since: Set<string>
  /** A write let the list go while it ran: it sorts again. */
  again: boolean
  done: Promise<boolean>
}

export class HolderKeeper implements HoldersPort {
  private readonly kept = new Map<string, Kept>()
  private readonly builds = new Map<string, Build>()
  /** One more each time the index is built again, which drops the sorts out. */
  private generation = 0
  private clock = 0
  private readonly build: ((nodeId: string) => Promise<HolderColumns | null>) | null
  private readonly from: number
  /** Resolved once the large write that holds the thread's sorts back has ended; null with none running. */
  private held: Promise<void> | null = null
  private unheld: (() => void) | null = null

  /**
   * `build`: where a whole read and sort goes, the search thread; without
   * it, here. `from`: the direct values from which a node's holders are
   * kept; a lighter node is read whole at each read (a test keeps every
   * node).
   */
  constructor({ build = null, from = LIST_FIRST_WINDOW }: { build?: ((nodeId: string) => Promise<HolderColumns | null>) | null; from?: number } = {}) {
    this.build = build
    this.from = from
  }

  /** As `ListKeeper.hold`: no sort starts on the search thread until a large write of your own ends. */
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

  /** The node's holders, kept: its entries in References' order, as they are now; null when none are kept. */
  keptOf(nodeId: string): readonly HolderEntry[] | null {
    const kept = this.kept.get(nodeId)
    if (kept === undefined) return null
    kept.asked = ++this.clock
    return kept.entries
  }

  /**
   * The node's holders read, sorted and kept, when it has enough values and
   * they aren't kept already; true when they are kept, false for a node too
   * light to keep or one the sort couldn't keep, which a read reads whole.
   */
  async ready(ctx: Ctx, nodeId: string): Promise<boolean> {
    for (let tries = 0; tries < 3; tries++) {
      if (this.kept.has(nodeId)) return true
      const out = this.builds.get(nodeId)
      if (out !== undefined) {
        await out.done
        continue
      }
      if (valuesNaming(ctx, nodeId) < this.from) return false
      if (!(await this.sort(ctx, nodeId))) return false
    }
    return false
  }

  /**
   * What a change set's writes changed: each kept node's holders it touched
   * moved, or the node's list let go. `followers` are the holders the edit's
   * end names, whose entries a rename's labels never move.
   */
  take(ctx: Ctx, changes: HolderChanges, followers: readonly string[] = []): void {
    if (changes.all === true) {
      this.clear()
      return
    }
    if (this.kept.size === 0 && this.builds.size === 0) return
    if (changes.globals.includes('definitions') || changes.globals.includes('tag-settings')) {
      this.kept.clear()
      for (const build of this.builds.values()) build.again = true
      return
    }
    const touched = new Set<string>([...changes.blocks, ...changes.fields, ...changes.tags, ...changes.places])
    if (followers.length > 0) {
      const own = new Set<string>([...changes.blocks, ...changes.tags, ...changes.places])
      for (const id of followers) if (!own.has(id)) touched.delete(id)
    }
    // A value block that comes to mention the node, or stops: its holders
    // enter or leave the list, named by no write of theirs. The block has
    // no place; asked once a take, and only when a node kept is named.
    const refs = new Set(changes.refs)
    let unplaced: boolean | null = null
    const mentionedAnew = (nodeId: string): boolean => {
      if (!refs.has(nodeId) || changes.blocks.length === 0) return false
      unplaced ??=
        statement(
          ctx.db,
          'SELECT EXISTS (SELECT 1 FROM json_each(?) j WHERE NOT EXISTS (SELECT 1 FROM placements WHERE block_id = j.value))',
          { pluck: true },
        ).get(JSON.stringify(changes.blocks)) === 1
      return unplaced
    }
    for (const nodeId of [...this.kept.keys()]) {
      if (mentionedAnew(nodeId) || touched.size > MOVED_HOLDERS) this.kept.delete(nodeId)
      else this.move(ctx, nodeId, present(this.kept.get(nodeId)), touched)
    }
    for (const [nodeId, build] of this.builds) {
      for (const id of touched) build.since.add(id)
      if (mentionedAnew(nodeId) || touched.size > MOVED_HOLDERS) build.again = true
    }
  }

  /** Nothing kept: the index was built again. A sort out answers nothing. */
  clear(): void {
    this.generation++
    this.kept.clear()
    this.builds.clear()
  }

  /** Reads and sorts the node's holders whole and keeps them; false when it can't. */
  private sort(ctx: Ctx, nodeId: string): Promise<boolean> {
    const generation = this.generation
    const build: Build = { since: new Set(), again: false, done: Promise.resolve(false) }
    // Out before it starts: a sort made here ends before its first await.
    this.builds.set(nodeId, build)
    build.done = (async () => {
      try {
        for (let tries = 0; tries < 3; tries++) {
          // A sort on the thread waits for a large write to end (`hold`).
          while (this.build !== null && this.held !== null) await this.held
          if (generation !== this.generation) return false
          build.again = false
          build.since.clear()
          const columns = this.build === null ? null : await this.build(nodeId)
          if (generation !== this.generation) return false
          if (build.again) continue
          const kept: Kept = { entries: columns === null ? readHolders(ctx, nodeId) : entriesOf(columns), perHolder: new Map(), asked: ++this.clock }
          for (const e of kept.entries) kept.perHolder.set(e.holder, (kept.perHolder.get(e.holder) ?? 0) + 1)
          this.kept.set(nodeId, kept)
          // The writes made while it ran, which its read may have missed.
          if (columns !== null && build.since.size > 0) {
            if (build.since.size > MOVED_HOLDERS) {
              this.kept.delete(nodeId)
              continue
            }
            this.move(ctx, nodeId, kept, build.since)
            if (!this.kept.has(nodeId)) continue
          }
          this.evict()
          return true
        }
        return false
      } finally {
        if (this.builds.get(nodeId) === build) this.builds.delete(nodeId)
      }
    })()
    return build.done
  }

  /** The node's entries of the holders among `touched` read again and placed, as many as hold it now. */
  private move(ctx: Ctx, nodeId: string, kept: Kept, touched: ReadonlySet<string>): void {
    if (touched.size === 0) return
    const ids = [...touched]
    let leaving = 0
    for (const id of ids) leaving += kept.perHolder.get(id) ?? 0
    const coming = holdersAmong(ctx, nodeId, ids)
    if (leaving === 0 && coming.length === 0) return
    if (leaving + coming.length > MOVED_HOLDERS) {
      this.kept.delete(nodeId)
      return
    }
    // Out of their places: one by one, or in one pass.
    if (leaving > 0) {
      const out = new Set(ids.filter((id) => kept.perHolder.has(id)))
      if (leaving <= SPLICED) {
        for (let i = kept.entries.length - 1; i >= 0 && leaving > 0; i--) {
          if (out.has(present(kept.entries[i]).holder)) {
            kept.entries.splice(i, 1)
            leaving--
          }
        }
      } else {
        kept.entries = kept.entries.filter((e) => !out.has(e.holder))
      }
      for (const id of out) kept.perHolder.delete(id)
    }
    if (coming.length === 0) return
    // Into theirs, by a binary search each.
    const placed = coming.map((entry) => ({ entry, at: indexFor(kept.entries, entry) }))
    if (placed.length <= SPLICED) {
      // Each insert moves the places after it: the last place first.
      placed.sort((a, b) => b.at - a.at || compareHolders(b.entry, a.entry))
      for (const { entry, at } of placed) kept.entries.splice(at, 0, entry)
    } else {
      placed.sort((a, b) => a.at - b.at || compareHolders(a.entry, b.entry))
      const merged: HolderEntry[] = []
      let next = 0
      for (let i = 0; i <= kept.entries.length; i++) {
        while (next < placed.length) {
          const p = present(placed[next])
          if (p.at !== i) break
          merged.push(p.entry)
          next++
        }
        if (i < kept.entries.length) merged.push(present(kept.entries[i]))
      }
      kept.entries = merged
    }
    for (const { entry } of placed) kept.perHolder.set(entry.holder, (kept.perHolder.get(entry.holder) ?? 0) + 1)
  }

  /** The nodes asked least lately go, past the nodes and entries kept. */
  private evict(): void {
    let entries = 0
    for (const kept of this.kept.values()) entries += kept.entries.length
    const byAge = [...this.kept].sort((a, b) => a[1].asked - b[1].asked)
    for (const [nodeId, kept] of byAge) {
      if (entries <= KEPT_ENTRIES && this.kept.size <= KEPT_NODES) break
      if (this.kept.size === 1) break
      this.kept.delete(nodeId)
      entries -= kept.entries.length
    }
  }
}

/** How many values name the node, from the kept count of its fields (`value_fields`): one row a definition, whatever the count. */
function valuesNaming(ctx: Ctx, nodeId: string): number {
  return statement(ctx.db, 'SELECT coalesce(sum(count), 0) FROM value_fields WHERE node = ?', { pluck: true }).get(nodeId) as number
}

/** Where `entry` goes: past every entry that comes before it. */
function indexFor(entries: readonly HolderEntry[], entry: HolderEntry): number {
  let lo = 0
  let hi = entries.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (compareHolders(present(entries[mid]), entry) < 0) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The nodes' holders kept, those heavy enough, before a read of them: nothing without a keeper. */
export async function holdersReady(ctx: Ctx, nodeIds: readonly string[]): Promise<void> {
  const holders = ctx.holders
  if (holders === undefined) return
  for (const id of new Set(nodeIds)) await holders.ready(ctx, id)
}
