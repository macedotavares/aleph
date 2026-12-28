// Following (docs/plans/network.md, rule 23): what the people this person
// follows made public, asked of each one's instance when the page opens.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { formatOrgWebLink, parsePageAddress, referenceAddress, type NetworkPerson, type PublicNode, type RemoteReference } from '@aleph/shared'
import type { FollowedNode } from '../lib/following-view.js'
import { PLACE_WORDS } from '../lib/network-words.js'
import { headOf, headsSnapshot, subscribeRemoteNodes } from '../lib/remote-nodes.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedCalls } from './usePublished.js'
import { allowInstance } from './useRemoteNode.js'

/** What each person's instance answered with: null for one that didn't. */
type Answers = ReadonlyMap<string, PublicNode[] | null>

export interface Followed {
  nodes: FollowedNode[]
  /** Some of the people followed haven't been read yet. */
  reading: boolean
  /** The people whose instance doesn't answer. */
  away: NetworkPerson[]
  /** `nodes` are read: their marks go. */
  read: (nodes: readonly PublicNode[]) => void
}

/** The nodes `people` made public, each asked of its author's instance as Following opens and as someone is followed. */
export function useFollowed(people: readonly NetworkPerson[]): Followed {
  const [answers, setAnswers] = useState<Answers>(new Map())
  useSyncExternalStore(subscribeRemoteNodes, headsSnapshot)
  const asked = useRef(new Set<string>())
  useEffect(() => {
    for (const { person, domain } of people) {
      if (asked.current.has(person)) continue
      asked.current.add(person)
      // Following someone is the yes to reading from their instance.
      if (domain !== null) allowInstance(domain, true)
      void shareIpc.network({ do: 'public', person }).then((answer) => {
        const read = answer.ok ? (answer.nodes ?? []) : null
        setAnswers((held) => new Map(held).set(person, read))
        // What this computer kept of a node may be older than the release the list tells of.
        for (const { reference, mark } of read ?? []) if (mark !== null) void publishedCalls.checkRemote(reference)
      })
    }
  }, [people])
  return {
    nodes: people.flatMap((person) => (answers.get(person.person) ?? []).map((node) => ({ node, person, name: headOf(node.reference)?.name ?? null }))),
    reading: people.some(({ person }) => !answers.has(person)),
    away: people.filter(({ person }) => answers.get(person) === null),
    read: (nodes) => {
      const ids = new Set(nodes.filter(({ mark }) => mark !== null).map(({ reference }) => reference.id))
      if (ids.size === 0) return
      setAnswers(
        (held) => new Map([...held].map(([who, list]) => [who, list?.map((one) => (ids.has(one.reference.id) ? { ...one, mark: null } : one)) ?? null])),
      )
      for (const { reference, at } of nodes) if (ids.has(reference.id)) void shareIpc.network({ do: 'seen', person: reference.author, node: reference.id, at })
    },
  }
}

/** The public node an address names, asked of its instance, which opening its link is the yes to. Null when it isn't there to read. */
export async function readPage(address: string): Promise<{ reference: RemoteReference; name: string; handle: string } | null> {
  const page = parsePageAddress(address)
  if (page === null) return null
  allowInstance(page.domain, true)
  const read = await publishedCalls.resolveRemote(address)
  return read.ok ? { reference: read.reference, name: read.name, handle: `@${page.handle}@${page.domain}` } : null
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
