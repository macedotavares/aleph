import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import { LIBRARY_BLOCK_ID, type BlockWithPlacement, type ChangeSet } from '@aleph/shared'
import { flushSync } from 'react-dom'
import { heardSeq, setBumpBridge, whenHeard } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { rowPresence, type RowPresence, type SwappedPlacement } from '../lib/row-presence.js'
import { snapshotRowLayouts } from '../lib/row-layout-group.js'
import { historyScope } from '../lib/history-scope.js'
import { auditBump, auditNotify } from '../lib/audit.js'
import { answeredUpTo } from '../lib/ipc.js'
import { landingFor, mergeChanges, relinkedBy, type OnScreen, type ShownEntries } from '../lib/land-changes.js'
import { shownCheck } from '../lib/shown-check.js'
import { historyStore } from '../services/history/history-store.js'

/**
 * `afterNotify` runs right after the topics are notified, before React paints
 * what they changed: undo writes a row's text into its editor there, in the
 * frame its lists land.
 *
 * `travel: false` says the bump moves no rows (typing's autosave refreshing
 * its list), so it doesn't let them travel. A refresh of everything always
 * does.
 *
 * `still` names blocks whose new rows arrive without a fade, since their
 * text was on screen already: a split's tail (`lib/row-presence.ts`).
 */
export interface BumpOptions {
  travel?: boolean
  still?: string[]
  /** Placements replaced in their slot, `[from, to]`: one row to the user (`lib/row-presence.ts`). */
  swapped?: SwappedPlacement[]
}
type BumpFn = (topics?: string[], afterNotify?: () => void, options?: BumpOptions) => void

export interface PrimeOptions {
  arrive?: boolean
  /**
   * A read ahead (`useDayPreload`): read by every list of that parent that
   * mounts while the prime lasts, where a prime is otherwise spent by the
   * first, since the continuous calendar's days take their rows from their
   * month's list; and lasting `SHARED_PRIME_TTL_MS`, its version its guard.
   */
  shared?: boolean
  /**
   * The list's version when its rows were read (`getVersion`). A list that
   * changed since takes no prime: its rows may be from before the change.
   */
  readAt?: number
}
type FetchLists = (parentIds: (string | null)[]) => Promise<BlockWithPlacement[][]>
/** Each block's row under each parent, alone; null for one no longer there. */
type FetchRows = (pairs: Array<[parentId: string, blockId: string]>) => Promise<Array<BlockWithPlacement | null>>

interface DataVersionContextValue {
  /** Subscribe to a specific topic. Returns the current version for that topic. */
  subscribe: (topic: string, callback: () => void) => () => void
  getVersion: (topic: string) => number
  /**
   * An edit is done: land what its writes changed, with the topics it names
   * (EA6, docs/plans/ea6-every-write-says-what-it-changed.md). Every change
   * set heard and not yet landed lands with it, once the window has heard
   * those the answers so far named (`answeredUpTo`), so an edit's own
   * writes land in its commit; with no topics, that is all it lands.
   *
   * A structural edit lands in one commit (`docs/plans/u3a-one-commit-edits.md`):
   * the children lists a bump names (`children:<id>`), and those its change
   * sets name on screen, are fetched first, in one call, and handed to their
   * `useChildren` hooks together. Left to refetch one by one, the lists
   * landed in separate commits, and the outline painted frames with a row in
   * two places or in none. The bump's other topics notify at once.
   */
  bump: BumpFn
  /**
   * Every list and row on screen reads again: a version of History opened or
   * closed, whose lists read from the version; a reload of the whole index.
   */
  refreshEverything: (afterNotify?: () => void) => void
  /** A change set heard; `own` when this window's calls wrote it, or no window's did. */
  hear: (changes: ChangeSet, own: boolean) => void
  /**
   * Fill a children list before it mounts, so it renders full on its first
   * frame: the hoist and unhoist hand the new view its rows this way. Read
   * by the next `useChildren` of that parent, while no bump has touched the
   * list since, and soon after or never. `arrive`: its rows fade in as
   * they mount, as an edit's new rows do (the hoist's, under the title's
   * morph).
   */
  primeChildren: (parentKey: string, items: BlockWithPlacement[], options?: PrimeOptions) => void
  /**
   * The list a bump or a prime left for this parent at this version, if any.
   * Read during render, so every `useChildren` a bump notifies shows its rows
   * in the render the notification causes: one commit, and every copy of a
   * list (a node shown in two places) in it.
   */
  readChildren: (parentKey: string, version: number) => BlockWithPlacement[] | undefined
  /** A `useChildren` has kept the list it read; a prime is spent. */
  keptChildren: (parentKey: string) => void
  /** A `useChildren` says its list is on screen, so a landing that names it reads it. */
  registerChildrenList: (parentKey: string) => () => void
  /**
   * A `useChildren` says which rows its list shows: for the next edit to
   * compare, and for a change set naming one of their blocks to read it.
   */
  showChildren: (parentKey: string, rows: readonly BlockWithPlacement[]) => void
  /**
   * A list of entries on screen says which blocks it shows, which lists it
   * read and which nodes its entries link to (References, a tag's page, the
   * Trash): a landing that names one notifies `topic`. Returns the
   * unsubscribe.
   */
  showBlocks: (topic: string, blocks: Iterable<string>, lists?: Iterable<string>, links?: Iterable<string>) => () => void
  /**
   * Whether a row comes or goes with the edit React is committing
   * (`lib/row-presence.ts`): read by a row as it mounts, to fade in, and as
   * it unmounts, to leave a closing space (`lib/row-leave.ts`).
   */
  isArriving: (placementId: string) => boolean
  isLeaving: (placementId: string) => boolean
  /**
   * A bump is fetching this list. A `useChildren` that mounts meanwhile (a
   * host Tab or a drop just expanded) waits for it, where its own fetch
   * could land a commit ahead of the other lists.
   */
  isRefreshing: (parentKey: string) => boolean
}

const GLOBAL_TOPIC = '*'
const CHILDREN_PREFIX = 'children:'

/**
 * Rows travel only in a commit where this topic changed (`useRowTravel`).
 * It changes with the lists a structural bump hands out, in the same
 * notification, so it lands in their commit. A view that loads, a list that
 * arrives late, a filter or a navigation move rows without it, and rows snap
 * to their places (motion rule 2). A collapse doesn't change it either: what
 * collapses shrinks on a tween and pushes the rows below along
 * (`CollapsibleBody`).
 */
const ROW_TRAVEL_TOPIC = 'row-travel'

/** Topic key of a children list: the parent's id, or `null` for the roots. */
function parentOfKey(key: string): string | null {
  return key === 'null' ? null : key
}

interface Stash {
  items: BlockWithPlacement[]
  /** The topic version the list is for; read at any other, it's stale. */
  version: number
  /** A bump's stash lives until its commit is over; a prime until kept, or briefly. */
  kind: 'bump' | 'prime'
  /** A prime every mount reads while it lasts (`PrimeOptions.shared`). */
  shared?: boolean
  /** When a prime was made, or which bump made the list. */
  at: number
  /**
   * The version of a node's history it was read from (H2), null for today.
   * Read in another, it's another version's list: a jump's prime that no
   * page took, its page already open, filled the next version's page as a
   * step remounted it, and a row's editor takes its text once (2026-10-18).
   */
  scope: string | null
}

/**
 * How long a prime waits for its list to mount. The hoist mounts it within a
 * frame or two; one left longer would show rows from before later edits.
 */
const PRIME_TTL_MS = 1000

/**
 * How long a read ahead waits (`PrimeOptions.shared`): a pause in the
 * scroll is longer than a hoist's frame, and an edit to the list since it
 * was read drops it whatever its age.
 */
const SHARED_PRIME_TTL_MS = 30_000

/** Past this many stashes, a prime sweeps out the primes no list read in time. */
const SWEEP_AT = 256

function primeLasts(s: Stash): number {
  return s.shared === true ? SHARED_PRIME_TTL_MS : PRIME_TTL_MS
}

/**
 * How deep a bump follows rows that appear for the first time. A subtree an
 * undo brings back mounts one level per row; past this, deeper lists fetch
 * for themselves.
 */
const NEW_ROW_DEPTH = 4

/**
 * A change set no edit of this window takes lands by itself once its writes
 * pause this long: a write fired with no bump still reaches the screen.
 */
const OWN_PAUSE_MS = 100

/** Another window's change sets land once its writes pause this long (W1). */
const OTHER_PAUSE_MS = 50

/**
 * What a landing brings: the lists its edit names, read wherever they are,
 * since a row the edit opens mounts its list in the commit (a change set's
 * are read only where on screen: the Library's filing after every move read
 * its 700 rows, and their rows four levels down, once a move, 2026-10-10),
 * and how its edit lands.
 */
interface Caller {
  lists: string[]
  others: string[]
  travel: boolean
  still: string[]
  swapped: SwappedPlacement[]
  after: Array<() => void>
}

const NO_CALLER: Caller = { lists: [], others: [], travel: true, still: [], swapped: [], after: [] }

/** The history's steps, as a landing waits for them (`historyStore`); tests pass their own. */
interface Steps {
  /** A step is open: its writes are under way. */
  open: () => boolean
  /** Hear each step close. Returns the unsubscribe. */
  onClose: (fn: () => void) => () => void
}

const HISTORY_STEPS: Steps = {
  open: () => historyStore.isBatching(),
  onClose: (fn) => historyStore.onStepClosed(fn),
}

/** Two bumps made inside one step, as the one that lands when it closes. */
function mergeCallers(a: Caller, b: Caller): Caller {
  return {
    lists: [...new Set([...a.lists, ...b.lists])],
    others: [...new Set([...a.others, ...b.others])],
    travel: a.travel || b.travel,
    still: [...new Set([...a.still, ...b.still])],
    swapped: [...a.swapped, ...b.swapped],
    after: [...a.after, ...b.after],
  }
}

export const DataVersionContext = createContext<DataVersionContextValue>({
  subscribe: () => () => {},
  getVersion: () => 0,
  bump: () => {},
  refreshEverything: () => {},
  hear: () => {},
  primeChildren: () => {},
  readChildren: () => undefined,
  keptChildren: () => {},
  registerChildrenList: () => () => {},
  showChildren: () => {},
  showBlocks: () => () => {},
  isArriving: () => false,
  isLeaving: () => false,
  isRefreshing: () => false,
})

export function DataVersionProvider({
  children,
  fetchLists = (ids) => localDataService.getChildrenOf(ids),
  fetchRows = (pairs) => Promise.all(pairs.map(([parentId, blockId]) => localDataService.getChildUnder(parentId, blockId))),
  answered = answeredUpTo,
  steps = HISTORY_STEPS,
}: {
  children: React.ReactNode
  /** How lists are fetched; tests pass their own. */
  fetchLists?: FetchLists
  /** How rows are fetched alone; tests pass their own. */
  fetchRows?: FetchRows
  /** The last change set an answer named (`lib/ipc.ts`); tests pass their own. */
  answered?: () => number
  /**
   * An edit's open step (a history batch): its writes are under way, and a
   * bump made inside it lands when the step closes, or the outline would
   * paint the edit half done.
   */
  steps?: Steps
}) {
  const versions = useRef(new Map<string, number>())
  const listeners = useRef(new Map<string, Set<() => void>>())
  const stashes = useRef(new Map<string, Stash>())
  const mountedLists = useRef(new Map<string, number>())
  const refreshing = useRef(new Map<string, number>())
  // What each list on screen shows, and what the edit being committed brings
  // and takes away.
  const shown = useRef(new Map<string, readonly string[]>())
  // The blocks of each list's rows, for a change set naming one.
  const shownBlocks = useRef(new Map<string, ReadonlySet<string>>())
  // The nodes each list's rows link to, whose tags their links draw.
  const shownLinks = useRef(new Map<string, ReadonlySet<string>>())
  // Each list's rows as shown, and the lists whose rows can be read alone
  // (`OnScreen.byRow`): a change to a row's block reads that row, and puts
  // it in the list.
  const shownRows = useRef(new Map<string, readonly BlockWithPlacement[]>())
  const byRowLists = useRef(new Set<string>())
  // The lists of entries on screen, each registration apart.
  const entries = useRef(new Map<string, Set<ShownEntries>>())
  const presence = useRef<(RowPresence & { at: number }) | null>(null)
  // Rows a prime brings, fading in when the primed list mounts them.
  const primedArrivals = useRef(new Set<string>())
  const bumpCount = useRef(0)
  const fetchRef = useRef(fetchLists)
  fetchRef.current = fetchLists
  const fetchRowsRef = useRef(fetchRows)
  fetchRowsRef.current = fetchRows
  const answeredRef = useRef(answered)
  answeredRef.current = answered
  const stepsRef = useRef(steps)
  stepsRef.current = steps
  // The bumps made inside the open step, as one.
  const inStep = useRef<Caller | null>(null)
  // Lists that began reading inside the open step (a closed row it opened):
  // they wait for its landing, which reads them with its other lists; and
  // those of them no landing has read yet.
  const openedInStep = useRef(new Set<string>())
  const awaiting = useRef(new Set<string>())
  // The change sets heard and not landed yet, in the order heard, and the
  // pauses after which they land by themselves.
  const queue = useRef<ChangeSet[]>([])
  const ownPause = useRef<ReturnType<typeof setTimeout> | null>(null)
  const otherPause = useRef<ReturnType<typeof setTimeout> | null>(null)

  const getVersion = useCallback((topic: string): number => {
    return (versions.current.get(topic) ?? 0) + (versions.current.get(GLOBAL_TOPIC) ?? 0)
  }, [])

  const subscribe = useCallback((topic: string, callback: () => void) => {
    // Subscribe to both the specific topic and the global topic
    for (const t of [topic, GLOBAL_TOPIC]) {
      if (!listeners.current.has(t)) listeners.current.set(t, new Set())
      listeners.current.get(t)!.add(callback)
    }
    return () => {
      for (const t of [topic, GLOBAL_TOPIC]) {
        const set = listeners.current.get(t)
        set?.delete(callback)
        if (set?.size === 0 && t !== GLOBAL_TOPIC) listeners.current.delete(t)
      }
    }
  }, [])

  const notify = useCallback((topics: string[]) => {
    for (const topic of topics) {
      versions.current.set(topic, (versions.current.get(topic) ?? 0) + 1)
      auditNotify(topic, listeners.current.get(topic)?.size ?? 0)
      listeners.current.get(topic)?.forEach(cb => cb())
    }
  }, [])

  /**
   * The lists asked for, and the lists of rows that appear in them for the
   * first time: a row an undo brings back, or a merge moves, mounts its own
   * list in the same commit, and would otherwise fetch it a frame late.
   */
  const fetchWithNewRows = useCallback(async (first: string[]) => {
    const keys = [...first]
    const lists = await fetchRef.current(first.map(parentOfKey))
    const known = new Set([...first, ...mountedLists.current.keys()])
    let batch = lists
    for (let depth = 0; depth < NEW_ROW_DEPTH; depth++) {
      const fresh = [...new Set(batch.flat().map((row) => row.block.id))].filter((id) => !known.has(id))
      if (fresh.length === 0) break
      fresh.forEach((id) => known.add(id))
      batch = await fetchRef.current(fresh)
      keys.push(...fresh)
      lists.push(...batch)
    }
    return { keys, lists }
  }, [])

  /**
   * The rows a landing reads alone (`Landing.rows`), each put into its list
   * as shown, where every other row keeps its object. A row its list's read
   * brought without facts (past its first, `ROW_FACTS_CAP`) stays without
   * them, as a whole read gives it. A list one of whose rows is no longer
   * under it is read whole.
   */
  const readRows = useCallback(async (reads: Array<[string, string[]]>) => {
    const keys: string[] = []
    const lists: BlockWithPlacement[][] = []
    if (reads.length === 0) return { keys, lists }
    const pairs = reads.flatMap(([key, ids]) => ids.map((id): [string, string] => [key, id]))
    const fresh = await fetchRowsRef.current(pairs)
    const read = new Map<string, BlockWithPlacement | null>()
    pairs.forEach(([key, id], i) => read.set(`${key} ${id}`, fresh[i] ?? null))
    const whole: string[] = []
    for (const [key, ids] of reads) {
      if (ids.some((id) => read.get(`${key} ${id}`) === null)) {
        whole.push(key)
        continue
      }
      keys.push(key)
      lists.push((shownRows.current.get(key) ?? []).map((row) => {
        const next = read.get(`${key} ${row.block.id}`)
        if (next === undefined || next === null) return row
        if (row.facts !== undefined) return next
        const { facts: _facts, ...rest } = next
        return rest
      }))
    }
    if (whole.length > 0) {
      keys.push(...whole)
      lists.push(...(await fetchRef.current(whole.map(parentOfKey))))
    }
    return { keys, lists }
  }, [])

  /**
   * Read `keys` in one call per level, and the rows `rows` names alone,
   * hand every list to its hooks in one notification with `toNotify`, then
   * `afterNotify`. `global`: every topic moves, a refresh of everything.
   */
  const fetchAndNotify = useCallback((
    keys: string[],
    toNotify: string[],
    afterNotify: (() => void) | undefined,
    landing: { global: boolean; travel: boolean; still: string[]; swapped: SwappedPlacement[]; seqs: number[] },
    rows: Array<[string, string[]]> = [],
  ) => {
    if (keys.length === 0 && rows.length === 0) {
      notify(toNotify)
      afterNotify?.()
      shownCheck.landed(landing.seqs)
      return
    }
    const reading = [...keys, ...rows.map(([key]) => key)]
    const settle = () => {
      for (const key of reading) {
        const n = (refreshing.current.get(key) ?? 1) - 1
        if (n <= 0) refreshing.current.delete(key)
        else refreshing.current.set(key, n)
      }
    }
    for (const key of reading) refreshing.current.set(key, (refreshing.current.get(key) ?? 0) + 1)
    // Each list is stashed for the version its notification leaves: a list
    // a change set names off screen, read as a new row's, moves too.
    const notified = new Set(toNotify)
    // The version of a node's history the lists are read from (`Stash.scope`).
    const scopeAt = historyScope()
    Promise.all([keys.length === 0 ? { keys: [], lists: [] } : fetchWithNewRows(keys), readRows(rows)]).then(
      ([whole, alone]) => ({ keys: [...whole.keys, ...alone.keys], lists: [...whole.lists, ...alone.lists] }),
    ).then(
      ({ keys: fetched, lists }) => {
        settle()
        // Every list is stashed for the version its hook will read once
        // notified, then all are notified in one go, so React renders them
        // in one commit. A new row's list isn't notified: its hook mounts
        // in that commit, at the version it has now.
        const at = ++bumpCount.current
        // Rows come and go only where they travel.
        if (landing.global || landing.travel) {
          presence.current = { ...rowPresence(shown.current, fetched, lists, new Set(landing.still), landing.swapped), at }
          // Every row's layout snapshot, taken now, while the DOM still shows
          // the lists as they were: a row that moves morphs from this box
          // (lib/row-layout-group.ts).
          snapshotRowLayouts()
        }
        fetched.forEach((key, i) => {
          awaiting.current.delete(key)
          stashes.current.set(key, {
            items: lists[i]!,
            version: getVersion(CHILDREN_PREFIX + key) + (landing.global || notified.has(CHILDREN_PREFIX + key) ? 1 : 0),
            kind: 'bump',
            at,
            scope: scopeAt,
          })
        })
        notify(toNotify)
        afterNotify?.()
        // A notified update renders, and its effects run, before the next
        // task, so a stash no hook kept by then belongs to a list that went
        // away. Left, a later mount of that parent would read it stale. A
        // later bump's stash for the same list stays.
        setTimeout(() => {
          for (const key of fetched) {
            const s = stashes.current.get(key)
            if (s?.kind === 'bump' && s.at === at) stashes.current.delete(key)
          }
          if (presence.current?.at === at) presence.current = null
        }, 0)
        shownCheck.landed(landing.seqs)
      },
      (err: unknown) => {
        // The hooks fetch for themselves, as before.
        settle()
        console.error('children refresh failed', err)
        notify(toNotify)
        afterNotify?.()
        shownCheck.landed(landing.seqs)
      },
    )
  }, [getVersion, notify, fetchWithNewRows, readRows])

  /** What the window shows, as the map reads it (`lib/land-changes.ts`). */
  const onScreen = useCallback((): OnScreen => {
    const merged = new Map<string, ShownEntries>()
    for (const [topic, regs] of entries.current) {
      if (regs.size === 1) {
        merged.set(topic, regs.values().next().value as ShownEntries)
        continue
      }
      const blocks = new Set<string>()
      const lists = new Set<string>()
      const links = new Set<string>()
      for (const r of regs) {
        for (const id of r.blocks) blocks.add(id)
        for (const id of r.lists) lists.add(id)
        for (const id of r.links) links.add(id)
      }
      merged.set(topic, { blocks, lists, links })
    }
    const lists = new Map<string, ReadonlySet<string>>()
    for (const [key, blocks] of shownBlocks.current) if (mountedLists.current.has(key)) lists.set(key, blocks)
    const links = new Map<string, ReadonlySet<string>>()
    for (const [key, targets] of shownLinks.current) if (mountedLists.current.has(key)) links.set(key, targets)
    const byRow = new Set<string>()
    for (const key of byRowLists.current) if (mountedLists.current.has(key)) byRow.add(key)
    return { lists, links, byRow, entries: merged, topics: listeners.current.keys() }
  }, [])

  const clearPauses = useCallback(() => {
    if (ownPause.current !== null) clearTimeout(ownPause.current)
    if (otherPause.current !== null) clearTimeout(otherPause.current)
    ownPause.current = null
    otherPause.current = null
  }, [])

  /** Every mounted list, and every topic: a refresh of everything. */
  const refreshEverything = useCallback((afterNotify?: () => void) => {
    const seqs = queue.current.map((c) => c.seq)
    queue.current = []
    clearPauses()
    fetchAndNotify([...mountedLists.current.keys()], [GLOBAL_TOPIC], afterNotify, { global: true, travel: true, still: [], swapped: [], seqs })
  }, [clearPauses, fetchAndNotify])

  /**
   * Land the change sets queued, with a caller's lists and how its edit
   * lands: the lists on screen they name read in one call per level, every
   * topic notified in one go.
   */
  const land = useCallback((caller: Caller) => {
    const sets = queue.current
    queue.current = []
    clearPauses()
    if (caller.others.length > 0) notify(caller.others)
    const afterNotify = caller.after.length === 0 ? undefined : () => caller.after.forEach((fn) => fn())
    const changes = mergeChanges(sets)
    // A list read ahead whose rows link to a node retagged, trashed or
    // restored draws the tags it had: it is read again when it mounts.
    const relinked = relinkedBy(changes)
    if (relinked.size > 0) {
      for (const [key, s] of stashes.current) {
        if (s.kind === 'prime' && s.items.some((row) => Object.keys(row.facts?.links ?? {}).some((id) => relinked.has(id)))) {
          stashes.current.delete(key)
        }
      }
    }
    if (changes.all) {
      fetchAndNotify([...mountedLists.current.keys()], [GLOBAL_TOPIC], afterNotify, { global: true, travel: true, still: [], swapped: [], seqs: changes.seqs })
      return
    }
    const landing = sets.length === 0 ? { lists: [], rows: [], topics: [] } : landingFor(changes, onScreen())
    const keys = [...new Set([...caller.lists, ...landing.lists])]
    // A row a change set names, read alone and put into its list, unless the
    // list is read whole (typing's save reads no list).
    const rows = landing.rows.filter(([key]) => !keys.includes(key))
    const listTopics = [...new Set([...caller.lists, ...landing.lists].map((key) => CHILDREN_PREFIX + key))]
    // Rows travel where an edit moves them: a list it names, or one its
    // writes changed. A list read again for a row's text or counts moves
    // none, and every row re-renders on the travel topic.
    const travel = caller.travel && (caller.lists.length > 0 || landing.lists.some((key) => changes.lists.has(key)))
    const toNotify = [...new Set([...listTopics, ...(travel ? [ROW_TRAVEL_TOPIC] : []), ...landing.topics])]
    fetchAndNotify(keys, toNotify, afterNotify, { global: false, travel, still: caller.still, swapped: caller.swapped, seqs: changes.seqs }, rows)
  }, [clearPauses, notify, fetchAndNotify, onScreen])

  /** Land once the window has heard every change set the answers so far named. */
  const landHeard = useCallback((caller: Caller) => {
    const upTo = answeredRef.current()
    if (heardSeq() >= upTo) land(caller)
    else void whenHeard(upTo).then(() => land(caller))
  }, [land])

  const bump: BumpFn = useCallback((topics?: string[], afterNotify?: () => void, options?: BumpOptions) => {
    auditBump(topics)
    const named = topics ?? []
    const caller: Caller = {
      lists: [...new Set(named.filter(t => t.startsWith(CHILDREN_PREFIX)).map(t => t.slice(CHILDREN_PREFIX.length)))],
      others: named.filter(t => !t.startsWith(CHILDREN_PREFIX)),
      travel: options?.travel !== false,
      still: options?.still ?? [],
      swapped: options?.swapped ?? [],
      after: afterNotify === undefined ? [] : [afterNotify],
    }
    // A bump inside an edit's open step (a helper's, each row's of a
    // selection's delete) lands when the step closes, with every other made
    // in it: the outline never paints the edit half done.
    if (stepsRef.current.open()) {
      inStep.current = inStep.current === null ? caller : mergeCallers(inStep.current, caller)
      return
    }
    landHeard(caller)
  }, [landHeard])

  // The step closed: what its bumps named lands, with its writes.
  useEffect(() => steps.onClose(() => {
    const opened = [...openedInStep.current]
    openedInStep.current.clear()
    const caller = inStep.current
    inStep.current = null
    if (caller !== null) landHeard(caller)
    if (opened.length === 0) return
    // The edit's landing, from the step or the bump after it, is reading
    // them by now (its own mark holds them). One no landing reads reads
    // for itself.
    setTimeout(() => {
      const unread: string[] = []
      for (const key of opened) {
        const n = (refreshing.current.get(key) ?? 1) - 1
        if (n > 0) refreshing.current.set(key, n)
        else refreshing.current.delete(key)
        if (awaiting.current.delete(key)) unread.push(CHILDREN_PREFIX + key)
      }
      if (unread.length > 0) notify(unread)
    }, 0)
  }), [steps, landHeard, notify])

  const hear = useCallback((changes: ChangeSet, own: boolean) => {
    // A version of History in view reads from the version: closing it reads
    // everything, so nothing heard meanwhile is kept.
    if (historyScope() !== null) return
    queue.current.push(changes)
    if (changes.all === true) {
      land(NO_CALLER)
      return
    }
    // An edit of this window lands its own writes; one fired with no bump
    // lands once the writes pause. Another window's land once its pause.
    // Neither lands while an edit's step is open.
    const pause = own ? ownPause : otherPause
    const ms = own ? OWN_PAUSE_MS : OTHER_PAUSE_MS
    const fire = () => {
      pause.current = null
      if (queue.current.length === 0) return
      if (stepsRef.current.open()) pause.current = setTimeout(fire, ms)
      else land(NO_CALLER)
    }
    if (pause.current !== null) clearTimeout(pause.current)
    pause.current = setTimeout(fire, ms)
  }, [land])

  // Expose the landing to the service-layer bridge so non-React code can
  // land edits and change sets too. Runs once per Provider mount.
  useEffect(() => {
    setBumpBridge({ bump, hear, notify })
    return () => {
      setBumpBridge(null)
      clearPauses()
    }
  }, [bump, hear, notify, clearPauses])

  const primeChildren = useCallback((parentKey: string, items: BlockWithPlacement[], options?: PrimeOptions) => {
    const version = getVersion(CHILDREN_PREFIX + parentKey)
    if (options?.readAt !== undefined && options.readAt !== version) return
    if (options?.arrive === true) {
      const ids = items.map((row) => row.placement.id)
      for (const id of ids) primedArrivals.current.add(id)
      // Read by the rows as they mount; gone with the prime if never read.
      setTimeout(() => { for (const id of ids) primedArrivals.current.delete(id) }, PRIME_TTL_MS)
    }
    const now = performance.now()
    stashes.current.set(parentKey, {
      items,
      version,
      kind: 'prime',
      at: now,
      scope: historyScope(),
      ...(options?.shared === true ? { shared: true } : {}),
    })
    if (stashes.current.size > SWEEP_AT) {
      for (const [key, s] of stashes.current) {
        if (s.kind === 'prime' && now - s.at > primeLasts(s)) stashes.current.delete(key)
      }
    }
  }, [getVersion])

  const readChildren = useCallback((parentKey: string, version: number) => {
    const s = stashes.current.get(parentKey)
    if (s === undefined || s.version !== version || s.scope !== historyScope()) return undefined
    if (s.kind === 'prime' && performance.now() - s.at > primeLasts(s)) return undefined
    return s.items
  }, [])

  const keptChildren = useCallback((parentKey: string) => {
    const s = stashes.current.get(parentKey)
    if (s?.kind !== 'prime' || s.shared === true) return
    stashes.current.delete(parentKey)
    // Its rows have mounted, and read whether they arrive.
    for (const row of s.items) primedArrivals.current.delete(row.placement.id)
  }, [])

  const registerChildrenList = useCallback((parentKey: string) => {
    const counts = mountedLists.current
    counts.set(parentKey, (counts.get(parentKey) ?? 0) + 1)
    // A row an edit opens inside its step: its rows come with the edit's
    // landing, in its commit, where a read of its own landed them a commit
    // ahead (a closed row reads no list until it opens, EA6).
    if (stepsRef.current.open() && !openedInStep.current.has(parentKey)) {
      openedInStep.current.add(parentKey)
      awaiting.current.add(parentKey)
      refreshing.current.set(parentKey, (refreshing.current.get(parentKey) ?? 0) + 1)
    }
    return () => {
      const n = (counts.get(parentKey) ?? 1) - 1
      if (n <= 0) {
        counts.delete(parentKey)
        shown.current.delete(parentKey)
        shownBlocks.current.delete(parentKey)
        shownLinks.current.delete(parentKey)
        shownRows.current.delete(parentKey)
        byRowLists.current.delete(parentKey)
      } else counts.set(parentKey, n)
    }
  }, [])

  const showChildren = useCallback((parentKey: string, rows: readonly BlockWithPlacement[]) => {
    shown.current.set(parentKey, rows.map((row) => row.placement.id))
    const blocks = new Set(rows.map((row) => row.block.id))
    shownBlocks.current.set(parentKey, blocks)
    shownLinks.current.set(parentKey, new Set(linkTargetsOf(rows)))
    shownRows.current.set(parentKey, rows)
    // A list read alone row by row: no view orders it, no block shows twice
    // in it, and it is neither the roots nor the Library, whose rows carry
    // the orphan mark its whole read gives.
    if (parentKey !== 'null' && parentKey !== LIBRARY_BLOCK_ID && blocks.size === rows.length && rows.every((row) => row.view === undefined)) {
      byRowLists.current.add(parentKey)
    } else byRowLists.current.delete(parentKey)
  }, [])

  const showBlocks = useCallback((topic: string, blocks: Iterable<string>, lists: Iterable<string> = [], links: Iterable<string> = []) => {
    const reg: ShownEntries = { blocks: new Set(blocks), lists: new Set(lists), links: new Set(links) }
    let regs = entries.current.get(topic)
    if (regs === undefined) entries.current.set(topic, (regs = new Set()))
    regs.add(reg)
    return () => {
      const now = entries.current.get(topic)
      now?.delete(reg)
      if (now?.size === 0) entries.current.delete(topic)
    }
  }, [])

  const isArriving = useCallback(
    (placementId: string) => presence.current?.arriving.has(placementId) === true || primedArrivals.current.has(placementId),
    [],
  )
  const isLeaving = useCallback((placementId: string) => presence.current?.leaving.has(placementId) === true, [])

  const isRefreshing = useCallback((parentKey: string) => refreshing.current.has(parentKey), [])

  return (
    <DataVersionContext.Provider value={{
      subscribe,
      getVersion,
      bump,
      refreshEverything,
      hear,
      primeChildren,
      readChildren,
      keptChildren,
      registerChildrenList,
      showChildren,
      showBlocks,
      isArriving,
      isLeaving,
      isRefreshing,
    }}>
      {children}
    </DataVersionContext.Provider>
  )
}

/** Subscribe to a specific topic and re-render when it (or global) changes. */
export function useTopicVersion(topic: string): number {
  const { subscribe, getVersion } = useContext(DataVersionContext)
  return useSyncExternalStore(
    (cb) => subscribe(topic, cb),
    () => getVersion(topic),
  )
}

/**
 * Several topics as one version, which moves when any of them does: a read
 * that shows what more than one kind of change lands.
 */
export function useTopicVersions(topics: readonly string[]): number {
  const { subscribe, getVersion } = useContext(DataVersionContext)
  const key = topics.join('\u0000')
  const sub = useCallback(
    (cb: () => void) => {
      const offs = key.split('\u0000').map((t) => subscribe(t, cb))
      return () => offs.forEach((off) => off())
    },
    [key, subscribe],
  )
  // The global topic counts once per topic in `getVersion`; the sum still
  // moves whenever any of them does.
  return useSyncExternalStore(sub, () => key.split('\u0000').reduce((sum, t) => sum + getVersion(t), 0))
}

/**
 * Say which blocks a list of entries on screen shows, which lists it read,
 * and which nodes its entries link to (`linkTargetsOf`), under `topic`: a
 * landing that names one notifies it (EA6). Read again whenever what it
 * shows changes.
 */
export function useShowBlocks(topic: string | null, blocks: readonly string[], lists: readonly string[] = [], links: readonly string[] = []): void {
  const { showBlocks } = useContext(DataVersionContext)
  const key = `${blocks.join(',')}|${lists.join(',')}|${links.join(',')}`
  useEffect(() => {
    if (topic === null) return
    const [b, l, k] = key.split('|') as [string, string, string]
    const ids = (s: string) => (s === '' ? [] : s.split(','))
    return showBlocks(topic, ids(b), ids(l), ids(k))
  }, [topic, key, showBlocks])
}

/** The nodes `rows` link to, by the facts their reads brought (`RowFacts.links`), each once and in order. */
export function linkTargetsOf(rows: Iterable<{ facts?: { links: Readonly<Record<string, unknown>> } }>): string[] {
  const out = new Set<string>()
  for (const row of rows) for (const id of Object.keys(row.facts?.links ?? {})) out.add(id)
  return [...out].sort()
}

/**
 * A row's `layoutDependency`. motion measures a row for a layout animation
 * only in a commit where this changes, so rows travel when an edit moves
 * them and nowhere else. Every row reads the same value, so
 * a row that remounts elsewhere in a commit that moved nothing (a navigation,
 * a filter) matches the one that left, and its shared `layoutId` doesn't fly
 * it in from there; in a travel commit the leaving copy still holds the
 * value from before, so Tab's morph does.
 */
export function useRowTravel(): number {
  return useTopicVersion(ROW_TRAVEL_TOPIC)
}

/**
 * For a list an edit changes outside a bump's lists (a Properties table):
 * `land(update)` applies the list's state update and moves the travel topic
 * in one commit, so its rows, and the rows it pushes, travel as a child
 * list's do. A list that loads, rather than one an edit moved, sets its
 * state plainly and snaps (motion rule 2).
 */
export function useTravelLanding(): (update: () => void) => void {
  const { bump } = useContext(DataVersionContext)
  return useCallback((update: () => void) => {
    flushSync(() => {
      update()
      bump([ROW_TRAVEL_TOPIC])
    })
  }, [bump])
}

export function useDataVersion() {
  const ctx = useContext(DataVersionContext)
  // Moves only on a refresh of everything: History, a reload.
  const version = useTopicVersion(GLOBAL_TOPIC)
  return {
    version,
    bump: ctx.bump,
    refreshEverything: ctx.refreshEverything,
    primeChildren: ctx.primeChildren,
  }
}

/**
 * A topic's version, read when it's needed and not subscribed to: a read
 * ahead notes the version its data is for, and drops the data if the topic
 * moved while it read.
 */
export function useVersionReader(): (topic: string) => number {
  return useContext(DataVersionContext).getVersion
}

/** A children list's topic, as `useChildren` subscribes to it. */
export function childrenTopic(parentId: string | null): string {
  return CHILDREN_PREFIX + (parentId ?? 'null')
}
