// Following (docs/plans/network.md, rule 23): what the people this person
// follows made public, asked of each one's instance while the page shows.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { formatOrgWebLink, referenceAddress, type NetworkPerson, type PublicNode, type RemoteReference } from '@aleph/shared'
import { askAgain } from '../lib/ask-again.js'
import { heldInPlace, type FollowedLists, type FollowedNode } from '../lib/following-view.js'
import { PLACE_WORDS } from '../lib/network-words.js'
import { headOf, headsSnapshot, subscribeRemoteNodes } from '../lib/remote-nodes.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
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
const pointed = (): boolean => document.querySelector('.following-outline:hover') !== null

/** `lists` with the marks of the nodes `ids` gone. */
const withRead = (lists: FollowedLists, ids: ReadonlySet<string>): FollowedLists =>
  new Map([...lists].map(([who, list]) => [who, list.map((one) => (ids.has(one.reference.id) ? { ...one, mark: null } : one))]))

/** What the people followed made public, as last read, and what the list shows of it. */
class Following {
  private latest: FollowedLists = new Map()
  private shown: FollowedLists = new Map()
  private away: ReadonlySet<string> = new Set()
  /** Moves when something is read here, so an answer asked for before it doesn't bring its mark back. */
  private reads = 0

  constructor(private readonly show: (shown: FollowedLists, away: ReadonlySet<string>) => void) {}

  private draw(): void {
    this.shown = pointed() ? heldInPlace(this.shown, this.latest) : this.latest
    this.show(this.shown, this.away)
  }

  /** The pointer left the list: what waited for it shows. */
  settle(): void {
    if (this.shown !== this.latest && !pointed()) this.draw()
  }

  /** Asks each of `people`'s instances what they made public now. Whether anything changed. */
  async ask(people: readonly NetworkPerson[]): Promise<boolean> {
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
    this.show(this.shown, this.away)
    for (const { reference, at } of marked) void shareIpc.network({ do: 'seen', person: reference.author, node: reference.id, at })
  }
}

/**
 * The nodes `people` made public, asked of each author's instance as Following opens, as someone is followed, and again
 * while it shows (`askAgain`), so a node its author stops sharing leaves the list and a new release joins it. Only the
 * author's own instance is asked, by an address that says nothing of who asks.
 */
export function useFollowed(people: readonly NetworkPerson[]): Followed {
  const [{ shown, away }, setState] = useState<{ shown: FollowedLists; away: ReadonlySet<string> }>({ shown: new Map(), away: new Set() })
  const [following] = useState(
    () =>
      new Following((lists, gone) => {
        setState({ shown: lists, away: gone })
      }),
  )
  useSyncExternalStore(subscribeRemoteNodes, headsSnapshot)
  const now = useRef(people)
  now.current = people
  const who = people.map(({ person }) => person).join(' ')
  useEffect(() => {
    if (who === '') return
    const settle = (): void => {
      following.settle()
    }
    const stop = askAgain(() => following.ask(now.current))
    document.addEventListener('pointermove', settle)
    document.documentElement.addEventListener('pointerleave', settle)
    return () => {
      stop()
      document.removeEventListener('pointermove', settle)
      document.documentElement.removeEventListener('pointerleave', settle)
    }
  }, [who, following])
  return {
    nodes: people.flatMap((person) => (shown.get(person.person) ?? []).map((node) => ({ node, person, name: headOf(node.reference)?.name ?? null }))),
    reading: people.some(({ person }) => !shown.has(person)),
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
  showToast(PLACE_WORDS.done)
}
