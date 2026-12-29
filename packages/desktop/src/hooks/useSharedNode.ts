// What a window shows of the shared nodes (docs/plans/shared-node.md, step
// 8): which nodes are shared, for the rows' read model, and for one node its
// members, its lock and whether this computer's changes have reached the
// relay, for the marks on its rows (`components/outline-item/SharedMarks.tsx`).
// The main process counts the changes that wait, from the node's send queue,
// and says they changed once the oldest has waited two seconds and each time
// the count moves after that (`sharing/node-send.ts`).
//
// The window asks the main process for none of it: the window's store holds
// what the main process sent last (`services/shared-nodes.ts`), which it sends
// at each change (a node shared, joined or let go, a member added, the relay
// reached or lost, a change waiting). Where nothing is shared, or sharing is
// off, nothing is sent and the set stays empty, and a row's one check is that
// the set is empty (`sharedOf` in `lib/decoration.ts`). A member's name
// is on their card in the node's document, which the window's copy holds
// (`services/shared-replica.ts`); who has a caret in the node comes from its
// presence. Colours come from the tag palette, by the member's order in the
// roster, so each person has one colour in every member's window.
//
// The Share window (step 9) can take a member's name and colour from here:
// `membersOf` and `memberColour`, exported when it does.

import { createContext, createElement, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  TAG_COLOR_NAMES,
  type MemberRole,
  type SharedMember,
  type SharedNodeDetails,
  type SharedNodeView,
  type SharedSendState,
  type TagColorName,
} from '@aleph/shared'
import { namesInWords } from '../lib/field-offer-words.js'
import { windowReplica, type SharedCaret, type SharedPeople, type SharedReplica } from '../services/shared-replica.js'
import { windowSharedNodes, type SharedNodesStore } from '../services/shared-nodes.js'

export type { SharedCaret, SharedNodesStore, SharedReplica }

const NOTHING_SHARED: ReadonlyMap<string, MemberRole> = new Map()

const SharedRoles = createContext<ReadonlyMap<string, MemberRole>>(NOTHING_SHARED)

/** Hands every row the shared nodes and what this person may do in each, read once for the window: a row reads them from context, with no subscription of its own. */
export function SharedNodesProvider({ children, store = windowSharedNodes() }: { children: ReactNode; store?: SharedNodesStore }) {
  const roles = useSyncExternalStore(store.subscribe, store.roles)
  return createElement(SharedRoles.Provider, { value: roles }, children)
}

/** The shared nodes by block id, each with what this person may do in it; empty where nothing is shared. */
export function useSharedRoles(): ReadonlyMap<string, MemberRole> {
  return useContext(SharedRoles)
}

/** Whether whoever reads this person's node by its link has an older version than it reads now. */
export function useReadersBehind(node: string, store: SharedNodesStore = windowSharedNodes()): boolean {
  return useSyncExternalStore(store.subscribe, () => readersBehind(node, store))
}

export function readersBehind(node: string, store: SharedNodesStore): boolean {
  const held = store.detailsOf(node)
  return held !== undefined && held.owner === held.you && held.audience === 'link-view' && (held.released?.changed ?? 0) > 0
}

/** Whether anyone with its link can open the shared node, as whoever can write in it should know (backlog #2193): what they can do in it, else null. */
export function openByLink(node: string, store: SharedNodesStore): 'link-view' | 'link-edit' | null {
  const held = store.detailsOf(node)
  if (held === undefined || held.ended || (held.owner !== held.you && held.role === 'view')) return null
  return held.audience === 'link-view' || held.audience === 'link-edit' ? held.audience : null
}

export function useOpenByLink(node: string, store: SharedNodesStore = windowSharedNodes()): 'link-view' | 'link-edit' | null {
  return useSyncExternalStore(store.subscribe, () => openByLink(node, store))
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
    const name = people?.names.get(member.person) ?? member.name ?? ''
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
 * whether this computer's changes have reached the relay. Null for a node
 * that isn't shared. `send` says `waiting` while the main process counts
 * changes that have waited their time (`SharedNodeDetails.unsent`). Asking
 * opens the window's copy of the node, where the members' names are.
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
  const details = store.detailsOf(node)
  if (details === undefined) return null
  const send: SharedSendState = details.unsent > 0 ? { state: 'waiting', count: details.unsent } : { state: 'sent' }
  return {
    node,
    role: details.role,
    owner: details.owner === details.you,
    lock: details.role === 'view' ? 'none' : 'text',
    ended: details.ended,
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
