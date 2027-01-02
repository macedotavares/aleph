// The nodes inside a shared one that the people in it don't have (docs/plans/network.md, rule 9; backlog #2410), for
// the Share window of its owner: which they are, who sees a grey "private node" row in their place, and the offer to
// share them too. The offer is a choice like any other in the window: nothing is shared before the window's one Share
// (#2182), and it covers the people named there, who aren't in the node yet. Someone with no handle has no inbox, so
// the offer passes them over: the window says so and has a button that copies a link to the node for them (#2261).
//
// What stands inside is read from the index, again once the writing pauses, since a node can be cloned in or taken out
// on another computer meanwhile. Who has each comes from the window's store of shared nodes.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { flattenOrgLabel } from '@aleph/org'
import { labelOf, type MemberRole, type NodeInside, type PublicKeyHex } from '@aleph/shared'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { insideLine, insideShared, networkFailure, shareInsideLabel, shareInsideWithLabel, untoldLine, untoldLinkLabel } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** Someone who is in the node, or will be once Share is pressed. */
export interface PersonHere {
  person: PublicKeyHex
  name: string
  /** They go by a handle, so a node can reach them: an invitation has no other way to. */
  reachable: boolean
  role: MemberRole
}

export interface NodesInside {
  /** Which nodes the people here don't have; null when they have them all. */
  line: string | null
  /** The switch that shares them too; null where there is none the person can share. */
  label: string | null
  on: boolean
  setOn: (on: boolean) => void
  /** Who can't be told about nodes that are this person's to share, and a link to copy for each; null where nobody. */
  untold: { line: string; links: Array<{ id: string; label: string }> } | null
  /** Shares what the switch offered with the people here. Null once it is done, else why it isn't. */
  share: () => Promise<string | null>
  /** The toast for a press that shared these alone. */
  done: string
}

const detailsOf = (inside: NodeInside) => (inside.sharedNode === null ? undefined : windowSharedNodes().detailsOf(inside.sharedNode))

/** Those of `people` who don't have the node: everyone, for one that isn't shared. */
function without(inside: NodeInside, people: readonly PersonHere[]): PersonHere[] {
  const members = new Set(detailsOf(inside)?.members.map((member) => member.person))
  return people.filter(({ person }) => !members.has(person))
}

/** Whether this person can share the node: one of their own that isn't shared yet, or one shared on its own whose owner they are. */
function canShare(inside: NodeInside): boolean {
  if (!inside.shareable) return false
  if (inside.sharedNode === null) return true
  const details = detailsOf(inside)
  return inside.sharedNode === inside.id && details !== undefined && details.owner === details.you && details.keyed
}

/** The people of `people` the node can be shared with from here. */
const offeredTo = (inside: NodeInside, people: readonly PersonHere[]): PersonHere[] =>
  canShare(inside) ? without(inside, people).filter(({ reachable }) => reachable) : []

const titleOf = (inside: NodeInside): string => labelOf(inside.content, inside.kind, flattenOrgLabel).trim()

/** What the window says of those with no handle, for the nodes among `lacked` that a link from here can open to them. */
function untoldOf(lacked: ReadonlyArray<{ node: NodeInside; by: readonly PersonHere[] }>): NodesInside['untold'] {
  const theirs = lacked.filter(({ node, by }) => canShare(node) && by.some(({ reachable }) => !reachable))
  if (theirs.length === 0) return null
  const names = new Map(theirs.flatMap(({ by }) => by.filter(({ reachable }) => !reachable).map(({ person, name }) => [person, name] as const)))
  return {
    line: untoldLine(
      [...names.values()],
      theirs.map(({ node }) => titleOf(node)),
    ),
    links: theirs.map(({ node }) => ({ id: node.id, label: untoldLinkLabel(titleOf(node)) })),
  }
}

/** What stands inside the node, read while someone else is in it; empty until the read answers. */
function useInside(nodeId: string, wanted: boolean): readonly NodeInside[] {
  const settled = useTopicVersion(GRAPH_SETTLED_TOPIC)
  const { version } = useDataVersion()
  const [inside, setInside] = useState<readonly NodeInside[]>([])
  // Sharing the node, or one inside it, moves what its rows belong to.
  const shared = useSyncExternalStore(windowSharedNodes().subscribe, () => windowSharedNodes().roles())
  useEffect(() => {
    if (!wanted) return
    let live = true
    void localDataService.getNodesInside(nodeId).then(
      (read) => {
        if (live) setInside(read)
      },
      (err: unknown) => {
        console.error('the nodes inside a shared one failed to read:', err)
      },
    )
    return () => {
      live = false
    }
  }, [nodeId, wanted, settled, version, shared])
  return wanted ? inside : []
}

/** Shares each of `ids` still inside with whoever of `people` still lacks it. The first failure stops it, and its words say why. */
async function shareEach(nodeId: string, ids: ReadonlySet<string>, people: readonly PersonHere[]): Promise<string | null> {
  for (const inside of await localDataService.getNodesInside(nodeId)) {
    if (!ids.has(inside.id)) continue
    for (const { person, role } of offeredTo(inside, people)) {
      const answer = await shareIpc.network({ do: 'share', node: inside.id, person, role })
      if (!answer.ok && answer.reason !== 'already-member') return networkFailure(answer.reason)
    }
  }
  return null
}

/** `people` are everyone in the node but its owner, whoever waits for Share among them; none for someone who can't share it. */
export function useNodesInside(nodeId: string, people: readonly PersonHere[]): NodesInside {
  const inside = useInside(nodeId, people.length > 0)
  const [wanted, setOn] = useState(false)
  const lacked = inside.map((node) => ({ node, by: without(node, people) })).filter(({ by }) => by.length > 0)
  const offers = lacked.filter(({ node }) => offeredTo(node, people).length > 0).map(({ node }) => node)
  const on = wanted && offers.length > 0
  const lacking = people.filter(({ person }) => lacked.some(({ by }) => by.some((one) => one.person === person)))
  const names = lacking.map(({ name }) => name)
  // Whom the press shares with: never someone with no handle, whom the switch and the toast leave unnamed.
  const got = new Set(offers.flatMap((node) => offeredTo(node, people).map(({ person }) => person)))
  const gotNames = lacking.filter(({ person }) => got.has(person)).map(({ name }) => name)
  const titles = offers.map(titleOf)
  const passedOver = lacking.some(({ reachable }) => !reachable)
  return {
    line:
      lacked.length === 0
        ? null
        : insideLine(
            lacked.map(({ node }) => titleOf(node)),
            lacked.every(({ by }) => by.length === lacking.length) ? names : null,
          ),
    label: offers.length === 0 ? null : passedOver ? shareInsideWithLabel(titles, gotNames) : shareInsideLabel(offers.length, lacked.length),
    on,
    setOn,
    untold: untoldOf(lacked),
    share: () => (on ? shareEach(nodeId, new Set(offers.map(({ id }) => id)), people) : Promise.resolve(null)),
    done: insideShared(titles, gotNames),
  }
}
