// What a window shows of the shared nodes (docs/plans/shared-node.md, step
// 8): which nodes are shared, for the rows' read model, and for one node its
// members, its lock and whether this window's changes have reached the relay,
// for the marks on its rows (`components/outline-item/SharedMarks.tsx`).
//
// The window asks the main process for the shared nodes once, from the first
// row on, and again each time it says they changed (a node shared, joined or
// let go, a member added, the relay reached or lost). Where nothing is
// shared, or sharing is off, the answer is empty, and a row's one check is
// that the set is empty (`sharedOf` in `lib/decoration.ts`). A member's name
// is on their card in the node's document, which the window's copy holds
// (`services/shared-replica.ts`); who has a caret in the node comes from its
// presence. Colours come from the tag palette, by the member's order in the
// roster, so each person has one colour in every member's window.
//
// The Share window (step 9) can take a member's name and colour from here:
// `membersOf` and `memberColour`, exported when it does.

import { createContext, createElement, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { TAG_COLOR_NAMES, type SharedMember, type SharedNodeDetails, type SharedNodeView, type SharedSendState, type TagColorName } from '@aleph/shared'
import { sharedDetailsIpc, type SharedDetailsSource } from '../lib/shared-ipc.js'
import { namesInWords } from '../lib/field-offer-words.js'
import { windowReplica, type SharedCaret, type SharedPeople, type SharedReplica } from '../services/shared-replica.js'

export type { SharedCaret, SharedReplica }

/** How long a change waits before the "not yet sent" mark shows, in milliseconds (step 8's table). */
export const UNSENT_SHOWS_MS = 2000

const NOTHING_SHARED: ReadonlySet<string> = new Set()

/** The changes this window sent to a node while the relay couldn't be reached: how many, and since when. */
interface Unsent {
  count: number
  since: number
}

/** The shared nodes as the main process last answered, and this window's changes that wait. */
export class SharedNodesStore {
  private details = new Map<string, SharedNodeDetails>()
  private ids: ReadonlySet<string> = NOTHING_SHARED
  private readonly unsent = new Map<string, Unsent>()
  private readonly listeners = new Set<() => void>()
  private stops: Array<() => void> = []
  private asking = false
  private again = false
  private version = 0

  constructor(
    private readonly source: SharedDetailsSource,
    private readonly clock: () => number = Date.now,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.stops.length === 0) this.start()
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** The block ids of the shared nodes: the same set until one is shared or let go. */
  readonly sharedIds = (): ReadonlySet<string> => this.ids

  /** Moves with every change to what this store holds. */
  readonly changes = (): number => this.version

  /** What the main process says of node `node`; undefined for a node not shared. */
  detailsOf(node: string): SharedNodeDetails | undefined {
    return this.details.get(node)
  }

  /** The changes this window sent to `node` that wait for the relay, and since when; null when none wait. */
  unsentOf(node: string): Unsent | null {
    return this.unsent.get(node) ?? null
  }

  private start(): void {
    this.stops = [
      this.source.onChanged(() => {
        this.ask()
      }),
      this.source.onSent((node) => {
        this.sent(node)
      }),
    ]
    this.ask()
  }

  private ask(): void {
    if (this.asking) {
      this.again = true
      return
    }
    this.asking = true
    this.source.nodes().then(
      (nodes) => {
        this.settle(nodes)
      },
      (e: unknown) => {
        console.error('[shared] the shared nodes could not be read', e)
        this.settle([])
      },
    )
  }

  private settle(nodes: readonly SharedNodeDetails[]): void {
    this.asking = false
    this.details = new Map(nodes.map((node) => [node.node, node]))
    const ids = new Set(this.details.keys())
    if (ids.size !== this.ids.size || [...ids].some((id) => !this.ids.has(id))) this.ids = ids.size === 0 ? NOTHING_SHARED : ids
    // What waited is sent once the relay answers: the main process sends its outbox on reconnect (D7).
    for (const node of [...this.unsent.keys()]) if (this.details.get(node)?.online !== false) this.unsent.delete(node)
    this.emit()
    if (this.again) {
      this.again = false
      this.ask()
    }
  }

  private sent(node: string): void {
    if (this.details.get(node)?.online !== false) return
    const was = this.unsent.get(node)
    this.unsent.set(node, { count: (was?.count ?? 0) + 1, since: was?.since ?? this.clock() })
    this.emit()
  }

  private emit(): void {
    this.version++
    for (const listener of [...this.listeners]) listener()
  }
}

let windowStore: SharedNodesStore | null = null

/** This window's store, over the preload bridge. Nothing is asked until a provider mounts. */
function windowSharedNodes(): SharedNodesStore {
  windowStore ??= new SharedNodesStore(sharedDetailsIpc)
  return windowStore
}

const SharedNodeIds = createContext<ReadonlySet<string>>(NOTHING_SHARED)

/** Hands every row the set of shared nodes, read once for the window: a row reads it from context, with no subscription of its own. */
export function SharedNodesProvider({ children, store = windowSharedNodes() }: { children: ReactNode; store?: SharedNodesStore }) {
  const ids = useSyncExternalStore(store.subscribe, store.sharedIds)
  return createElement(SharedNodeIds.Provider, { value: ids }, children)
}

/** The block ids of the shared nodes; empty where nothing is shared. */
export function useSharedNodeIds(): ReadonlySet<string> {
  return useContext(SharedNodeIds)
}

/** The palette's hues a member takes: every tag colour but the neutral one, which reads as the muted ink of a member away. */
const MEMBER_COLOURS = TAG_COLOR_NAMES.filter((name) => name !== 'neutral')

/** The colour of the member at `index` in the roster: the tag palette's hues, in its order. */
function memberColour(index: number): TagColorName {
  return MEMBER_COLOURS[index % MEMBER_COLOURS.length] ?? 'purple'
}

/** What a disc the bullet's size holds of a name: its first letter, as a capital; "?" for a member whose card hasn't come. */
function initialOf(name: string): string {
  const first = Array.from(name.trim())[0]
  return first === undefined ? '?' : first.toLocaleUpperCase()
}

/** A member's name while their card hasn't reached this window. */
const NO_NAME = 'Someone'

/** The node's members as a window shows them, in the roster's order (the owner first), from what the main process says and what the copy holds. */
function membersOf(details: SharedNodeDetails, people: SharedPeople | null): SharedMember[] {
  return details.members.map((member, index) => {
    const you = member.person === details.you
    const name = people?.names.get(member.person) ?? ''
    return {
      person: member.person,
      name: name === '' ? NO_NAME : name,
      initials: initialOf(name),
      colour: memberColour(index),
      here: you || (people?.here.has(member.person) ?? false),
      you,
      role: member.role,
    }
  })
}

/** The initials' tooltip: "Shared with Bea Sousa", the others listed in words past one name. */
export function sharedWithWords(others: readonly SharedMember[]): string {
  return `Shared with ${namesInWords(others.map((member) => member.name))}`
}

/** The "not yet sent" mark's tooltip. */
export function unsentWords(count: number): string {
  const one = count === 1
  return `${count.toLocaleString('en')} ${one ? 'change' : 'changes'} not yet sent. Aleph sends ${one ? 'it' : 'them'} when it reaches the relay.`
}

/** The tooltip of a mention of a node this workspace doesn't hold: the other member's name when there is one other. */
export function privateNodeWords(others: readonly SharedMember[]): string {
  const [only] = others
  return `A node ${others.length === 1 && only !== undefined ? only.name : 'another member'} hasn’t shared`
}

/**
 * What the window shows of the shared node `node`: its members, its lock and
 * whether this window's changes have reached the relay. Null for a node that
 * isn't shared. `send` says `waiting` once a change has waited
 * `UNSENT_SHOWS_MS`. Asking opens the window's copy of the node, where the
 * members' names are.
 */
export function useSharedNode(node: string, replica: SharedReplica = windowReplica(), store: SharedNodesStore = windowSharedNodes()): SharedNodeView | null {
  // Each change of the store or of the copy's people renders this again; what it reads is read below.
  useSyncExternalStore(store.subscribe, store.changes)
  const [, setPeopleTick] = useState(0)
  useEffect(
    () =>
      replica.watchMarks(() => {
        setPeopleTick((n) => n + 1)
      }),
    [replica],
  )
  const unsent = store.unsentOf(node)
  const [now, setNow] = useState(() => Date.now())
  // The mark shows once the oldest change has waited its time: one timer, set again when the wait starts over.
  const showsAt = unsent === null ? null : unsent.since + UNSENT_SHOWS_MS
  useEffect(() => {
    if (showsAt === null) return
    const wait = showsAt - Date.now()
    if (wait <= 0) {
      setNow(Date.now())
      return
    }
    const timer = setTimeout(() => {
      setNow(Date.now())
    }, wait)
    return () => {
      clearTimeout(timer)
    }
  }, [showsAt])

  const details = store.detailsOf(node)
  if (details === undefined) return null
  const send: SharedSendState = unsent !== null && showsAt !== null && now >= showsAt ? { state: 'waiting', count: unsent.count } : { state: 'sent' }
  return {
    node,
    role: details.role,
    owner: details.owner === details.you,
    lock: details.role === 'view' ? 'none' : 'text',
    send,
    members: membersOf(details, replica.people(node)),
  }
}

/** The node's members other than the person using this Aleph, in the roster's order. */
export function othersOf(view: SharedNodeView): SharedMember[] {
  return view.members.filter((member) => !member.you)
}

/** What a row's marks read of the window's copy of its node. */
export interface SharedRowReads {
  /** The other members' carets in the row, as shared offsets; none while the copy isn't open. */
  carets(): SharedCaret[]
  /** Whether a mention of `id` is of a node this workspace doesn't hold (D4); false while the index is asked. */
  isPrivate(id: string): boolean
  /** Called each time either may answer differently. Returns the way to stop. */
  watch(callback: () => void): () => void
}

/** What the marks over row `blockId`'s text read of the window's copy, the same reader while the row and the copy stay. */
export function useSharedRow(blockId: string, replica: SharedReplica = windowReplica()): SharedRowReads {
  return useMemo(
    () => ({
      carets: () => replica.row(blockId)?.carets() ?? [],
      isPrivate: (id) => replica.label(id) === null,
      watch: (callback) => {
        const stops = [replica.watchMarks(callback), replica.watch(callback)]
        return () => {
          for (const stop of stops) stop()
        }
      },
    }),
    [replica, blockId],
  )
}
