import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { flushSync } from 'react-dom'
import { setBumpBridge } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { rowPresence, type RowPresence, type SwappedPlacement } from '../lib/row-presence.js'
import { snapshotRowLayouts } from '../lib/row-layout-group.js'
import { historyScope } from '../lib/history-scope.js'
import { auditBump, auditNotify } from '../lib/audit.js'

/**
 * `afterNotify` runs right after the topics are notified, before React paints
 * what they changed: undo writes a row's text into its editor there, in the
 * frame its lists land.
 *
 * `travel: false` says the bump moves no rows (typing's autosave refreshing
 * its list), so it doesn't let them travel. A global bump always does.
 *
 * `still` names blocks whose new rows arrive without a fade, since their
 * text was on screen already: a split's tail (`lib/row-presence.ts`).
 */
export interface BumpOptions {
  travel?: boolean
  still?: string[]
  /** Placements replaced in their slot, `[from, to]`: one row to the user (`lib/row-presence.ts`). */
  swapped?: SwappedPlacement[]
  /**
   * A write's side effect on a list that may be off screen (the Library's
   * filing after every move, `touchesLibrary`): its lists are fetched only
   * where they are on screen, and one that mounts later reads for itself.
   * Without it every list named is fetched, mounted or not, since a
   * structural edit names the list it opens (Tab into a childless row) so
   * the rows land in its commit. Measured on a 3,700-heading workspace:
   * fifteen moves fetched the Library's 700 rows, and their rows four
   * levels down, once a move, 75 reads and two seconds (2026-10-10).
   */
  lazy?: boolean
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

interface DataVersionContextValue {
  /** Subscribe to a specific topic. Returns the current version for that topic. */
  subscribe: (topic: string, callback: () => void) => () => void
  getVersion: (topic: string) => number
  /**
   * Bump one or more topics. If no topics given, bumps the global topic (all
   * hooks refresh).
   *
   * A structural edit lands in one commit (`docs/plans/u3a-one-commit-edits.md`):
   * the children lists a bump names (`children:<id>`), or every mounted list
   * on a global bump, are fetched first, in one call, and handed to their
   * `useChildren` hooks together. Left to refetch one by one, the lists
   * landed in separate commits, and the outline painted frames with a row in
   * two places or in none. Other topics notify at once.
   */
  bump: BumpFn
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
  /** A `useChildren` says its list is on screen, so a global bump refreshes it. */
  registerChildrenList: (parentKey: string) => () => void
  /** A `useChildren` says which rows its list shows, for the next edit to compare. */
  showChildren: (parentKey: string, placementIds: readonly string[]) => void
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

export const DataVersionContext = createContext<DataVersionContextValue>({
  subscribe: () => () => {},
  getVersion: () => 0,
  bump: () => {},
  primeChildren: () => {},
  readChildren: () => undefined,
  keptChildren: () => {},
  registerChildrenList: () => () => {},
  showChildren: () => {},
  isArriving: () => false,
  isLeaving: () => false,
  isRefreshing: () => false,
})

export function DataVersionProvider({
  children,
  fetchLists = (ids) => localDataService.getChildrenOf(ids),
}: {
  children: React.ReactNode
  /** How lists are fetched; tests pass their own. */
  fetchLists?: FetchLists
}) {
  const versions = useRef(new Map<string, number>())
  const listeners = useRef(new Map<string, Set<() => void>>())
  const stashes = useRef(new Map<string, Stash>())
  const mountedLists = useRef(new Map<string, number>())
  const refreshing = useRef(new Map<string, number>())
  // What each list on screen shows, and what the edit being committed brings
  // and takes away.
  const shown = useRef(new Map<string, readonly string[]>())
  const presence = useRef<(RowPresence & { at: number }) | null>(null)
  // Rows a prime brings, fading in when the primed list mounts them.
  const primedArrivals = useRef(new Set<string>())
  const bumpCount = useRef(0)
  const fetchRef = useRef(fetchLists)
  fetchRef.current = fetchLists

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
        listeners.current.get(t)?.delete(callback)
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

  const bump: BumpFn = useCallback((topics?: string[], afterNotify?: () => void, options?: BumpOptions) => {
    auditBump(topics)
    const global = topics === undefined || topics.length === 0
    const listTopics = global ? [] : [...new Set(topics.filter(t => t.startsWith(CHILDREN_PREFIX)))]
    if (!global) {
      const others = topics.filter(t => !t.startsWith(CHILDREN_PREFIX))
      if (others.length > 0) notify(others)
      if (listTopics.length === 0) {
        afterNotify?.()
        return
      }
    }
    const named = listTopics.map(t => t.slice(CHILDREN_PREFIX.length))
    const keys = global
      ? [...mountedLists.current.keys()]
      : options?.lazy
        ? named.filter(key => mountedLists.current.has(key))
        : named
    // The travel topic goes out with the lists, so rows travel in their
    // commit. A global bump moves every topic, travel with them.
    const toNotify = global
      ? [GLOBAL_TOPIC]
      : options?.travel === false ? listTopics : [...listTopics, ROW_TRAVEL_TOPIC]
    if (keys.length === 0) {
      notify(toNotify)
      afterNotify?.()
      return
    }
    const settle = () => {
      for (const key of keys) {
        const n = (refreshing.current.get(key) ?? 1) - 1
        if (n <= 0) refreshing.current.delete(key)
        else refreshing.current.set(key, n)
      }
    }
    for (const key of keys) refreshing.current.set(key, (refreshing.current.get(key) ?? 0) + 1)
    const notified = new Set(keys)
    // The version of a node's history the lists are read from (`Stash.scope`).
    const scopeAt = historyScope()
    fetchWithNewRows(keys).then(
      ({ keys: fetched, lists }) => {
        settle()
        // Every list is stashed for the version its hook will read once
        // notified, then all are notified in one go, so React renders them
        // in one commit. A new row's list isn't notified: its hook mounts
        // in that commit, at the version it has now.
        const at = ++bumpCount.current
        // Rows come and go only where they travel.
        if (global || options?.travel !== false) {
          presence.current = { ...rowPresence(shown.current, fetched, lists, new Set(options?.still), options?.swapped ?? []), at }
          // Every row's layout snapshot, taken now, while the DOM still shows
          // the lists as they were: a row that moves morphs from this box
          // (lib/row-layout-group.ts).
          snapshotRowLayouts()
        }
        fetched.forEach((key, i) => {
          stashes.current.set(key, {
            items: lists[i]!,
            version: getVersion(CHILDREN_PREFIX + key) + (global || notified.has(key) ? 1 : 0),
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
      },
      (err: unknown) => {
        // The hooks fetch for themselves, as before.
        settle()
        console.error('children refresh failed', err)
        notify(toNotify)
        afterNotify?.()
      },
    )
  }, [getVersion, notify, fetchWithNewRows])

  // Expose the bump to the service-layer bridge so non-React code can
  // emit topic bumps too. Runs once per Provider mount.
  useEffect(() => {
    setBumpBridge(bump)
  }, [bump])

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
    return () => {
      const n = (counts.get(parentKey) ?? 1) - 1
      if (n <= 0) {
        counts.delete(parentKey)
        shown.current.delete(parentKey)
      } else counts.set(parentKey, n)
    }
  }, [])

  const showChildren = useCallback((parentKey: string, placementIds: readonly string[]) => {
    shown.current.set(parentKey, placementIds)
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
      primeChildren,
      readChildren,
      keptChildren,
      registerChildrenList,
      showChildren,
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
  // For backward compat: version subscribes to global topic
  const version = useTopicVersion(GLOBAL_TOPIC)
  return {
    version,
    bump: ctx.bump,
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
