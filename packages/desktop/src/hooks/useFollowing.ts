// Following (docs/plans/network.md, rule 23): what the people this person
// follows made public, asked of each one's instance while Public or the window
// of people shows. The window keeps what it was told last, so the list is there
// as Back returns to it.

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { formatOrgWebLink, referenceAddress, type NetworkPerson, type PublicNode, type RemoteReference } from '@aleph/shared'
import { askAgain } from '../lib/ask-again.js'
import { heldInPlace, type FollowedLists, type FollowedNode } from '../lib/following-view.js'
import { sayPlaced } from '../lib/place-shared.js'
import { headOf, headsSnapshot, subscribeRemoteNodes } from '../lib/remote-nodes.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedCalls } from './usePublished.js'
import { allowInstance } from './useRemoteNode.js'

export interface Followed {
  nodes: FollowedNode[]
  /** Some of the people followed haven't been read yet. */
  reading: boolean
  /** The people whose instance doesn't answer. */
  away: NetworkPerson[]
  /** `nodes` are read: their marks go. */
  read: (nodes: readonly PublicNode[]) => void
}

/** As many instances as are asked at once. */
const AT_ONCE = 8

/** Whether the pointer is on the list, whose rows then stay where they are. */
const pointed = (): boolean => document.querySelector('.network-public:hover') !== null

/** `lists` with the marks of the nodes `ids` gone. */
const withRead = (lists: FollowedLists, ids: ReadonlySet<string>): FollowedLists =>
  new Map([...lists].map(([who, list]) => [who, list.map((one) => (ids.has(one.reference.id) ? { ...one, mark: null } : one))]))

interface Shown {
  lists: FollowedLists
  away: ReadonlySet<string>
}

/** What the people followed made public, as last read, and what the list shows of it. */
class Following {
  private latest: FollowedLists = new Map()
  private shown: FollowedLists = new Map()
  private away: ReadonlySet<string> = new Set()
  /** Moves when something is read here, so an answer asked for before it doesn't bring its mark back. */
  private reads = 0
  private current: Shown = { lists: new Map(), away: new Set() }
  private readonly listeners = new Set<() => void>()
  private watching = 0
  private stop: (() => void) | null = null

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly snapshot = (): Shown => this.current

  private show(): void {
    this.current = { lists: this.shown, away: this.away }
    for (const listener of this.listeners) listener()
  }

  /** Asks about `people` again and again until the returned release, once however many parts of the window show them. */
  watch(people: () => readonly NetworkPerson[]): () => void {
    this.watching += 1
    if (this.watching === 1) this.start(people)
    return () => {
      this.watching -= 1
      if (this.watching === 0) this.stop?.()
    }
  }

  private start(people: () => readonly NetworkPerson[]): void {
    const settle = (): void => {
      this.settle()
    }
    const stop = askAgain(() => this.ask(people()))
    document.addEventListener('pointermove', settle)
    document.documentElement.addEventListener('pointerleave', settle)
    this.stop = () => {
      stop()
      document.removeEventListener('pointermove', settle)
      document.documentElement.removeEventListener('pointerleave', settle)
    }
  }

  private draw(): void {
    this.shown = pointed() ? heldInPlace(this.shown, this.latest) : this.latest
    this.show()
  }

  /** The pointer left the list: what waited for it shows. */
  private settle(): void {
    if (this.shown !== this.latest && !pointed()) this.draw()
  }

  /** Asks each of `people`'s instances what they made public now. Whether anything changed. */
  private async ask(people: readonly NetworkPerson[]): Promise<boolean> {
    let moved = false
    for (let from = 0; from < people.length; from += AT_ONCE) {
      const changed = await Promise.all(people.slice(from, from + AT_ONCE).map((person) => this.askOne(person)))
      moved ||= changed.includes(true)
    }
    return moved
  }

  private async askOne({ person, domain }: NetworkPerson): Promise<boolean> {
    // Following someone is the yes to reading from their instance.
    if (domain !== null) allowInstance(domain, true)
    const { reads } = this
    const answer = await shareIpc.network({ do: 'public', person })
    if (reads !== this.reads) return true
    const before = this.latest.get(person)
    // An instance that doesn't answer leaves the list as it was last read.
    const nodes = answer.ok ? (answer.nodes ?? []) : (before ?? [])
    const same = answer.ok !== this.away.has(person) && before !== undefined && JSON.stringify(before) === JSON.stringify(nodes)
    if (same) return false
    const away = new Set(this.away)
    if (answer.ok) away.delete(person)
    else away.add(person)
    this.away = away
    this.latest = new Map(this.latest).set(person, nodes)
    this.draw()
    // What this computer kept of a node may be older than the release the list tells of.
    const held = new Map(before?.map(({ reference, at }) => [reference.id, at]))
    for (const { reference, mark, at } of nodes) if (mark !== null && held.get(reference.id) !== at) void publishedCalls.checkRemote(reference)
    return true
  }

  readonly read = (nodes: readonly PublicNode[]): void => {
    const marked = nodes.filter(({ mark }) => mark !== null)
    if (marked.length === 0) return
    this.reads += 1
    const ids = new Set(marked.map(({ reference }) => reference.id))
    const inStep = this.shown === this.latest
    this.latest = withRead(this.latest, ids)
    this.shown = inStep ? this.latest : withRead(this.shown, ids)
    this.show()
    for (const { reference, at } of marked) void shareIpc.network({ do: 'seen', person: reference.author, node: reference.id, at })
  }
}

const following = new Following()

/**
 * The nodes `people` made public, asked of each author's instance as Public opens, as someone is followed, and again
 * while it shows (`askAgain`), so a node its author stops sharing leaves the list and a new release joins it. Only the
 * author's own instance is asked, by an address that says nothing of who asks. With nobody, it asks nothing.
 */
export function useFollowed(people: readonly NetworkPerson[]): Followed {
  const { lists, away } = useSyncExternalStore(following.subscribe, following.snapshot)
  useSyncExternalStore(subscribeRemoteNodes, headsSnapshot)
  const now = useRef(people)
  now.current = people
  const who = people.map(({ person }) => person).join(' ')
  useEffect(() => (who === '' ? undefined : following.watch(() => now.current)), [who])
  return {
    nodes: people.flatMap((person) => (lists.get(person.person) ?? []).map((node) => ({ node, person, name: headOf(node.reference)?.name ?? null }))),
    reading: people.some(({ person }) => !lists.has(person)),
    away: people.filter(({ person }) => away.has(person)),
    read: following.read,
  }
}

/** Puts a public node under `under`: a row that is the node, which follows its author's releases. */
export async function placePublic(reference: RemoteReference, name: string, under: string): Promise<void> {
  const last = (await localDataService.getChildren(under)).at(-1)
  await localDataService.createBlock(
    formatOrgWebLink(referenceAddress(reference), name),
    null,
    under,
    last?.placement.position ?? 'a0',
    last === undefined ? {} : { after: last.placement.position },
  )
  // Its rows are read now, so the whole of it stays if its author stops sharing it.
  void publishedCalls.remoteUnder(reference, reference.id, 0)
  await sayPlaced(under)
}
