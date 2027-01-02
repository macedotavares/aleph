// The node's private link in the Share window (docs/plans/network-2-links.md, 2b, What step 5 does): who came by it and
// who of them stays when it stops letting people edit, who left since it was made, a new link in its place, and the
// copy of it. Like everything in the window, a choice here holds from the press of its button; `useShareEveryone`
// makes that press, and holds the choice of who the link lets in.
//
// The link is a secret: it is asked for at the press that copies or opens it, and held nowhere in a window.

import { useState } from 'react'
import type { LinkBehind, LinkSetting, LinkWait, NetworkAction, NetworkAnswer, NodeAudience, NodeMember, SharedNodeDetails } from '@aleph/shared'
import { fullHandle, networkFailure } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { NO_NAME } from '../lib/sharing-words.js'

const asked = (action: NetworkAction): Promise<NetworkAnswer> =>
  shareIpc.network(action).catch((): NetworkAnswer => {
    // why: a call the main process threw at reads as one it refused, so the window says so and can be used again.
    return { ok: false, reason: 'failed' }
  })

const nameOf = (one: Pick<NodeMember, 'name' | 'handle' | 'domain'>): string => one.name ?? fullHandle(one) ?? NO_NAME

/** Someone who came by the link, and whether they stay once it stops letting people edit. */
interface CameByLink {
  person: string
  name: string
  stays: boolean
}

export interface ShareLink {
  /** Who the link lets in now. */
  held: LinkSetting
  came: CameByLink[]
  keep: (person: string, stays: boolean) => void
  /** The names of the people named to view, who can edit while anyone with the link can. */
  raised: string[]
  /** The names of those who were in the node since the link was made and aren't now. */
  left: string[]
  /** A new link waits for the window's button. */
  reset: boolean
  setReset: (reset: boolean) => void
  waits: LinkWait | null
  /** What whoever reads by the link doesn't have yet, all zero where they have the latest; null while it isn't known. */
  behind: LinkBehind | null
}

/** The link as the window shows it, and the call that makes `to` hold for it. */
export function useShareLink(
  nodeId: string,
  node: SharedNodeDetails | null,
): ShareLink & { commit: (to: LinkSetting) => Promise<NetworkAnswer>; release: () => Promise<NetworkAnswer> } {
  /** Those who came by the link and go with it: everyone else of them stays, as the people above them in the window do. */
  const [going, setGoing] = useState<ReadonlySet<string>>(new Set())
  const [reset, setReset] = useState(false)
  const members = node?.members.filter(({ person }) => person !== node.owner) ?? []
  const came = members
    .filter(({ byLink }) => byLink === true)
    .map((member) => ({ person: member.person, name: nameOf(member), stays: !going.has(member.person) }))
  return {
    held: node?.link ?? 'people',
    came,
    keep: (person, stays) => {
      setGoing((before) => new Set(stays ? [...before].filter((one) => one !== person) : [...before, person]))
    },
    raised: members.filter(({ role, byLink }) => role === 'view' && byLink !== true).map(nameOf),
    left: (node?.linkLeft ?? []).map(nameOf),
    reset,
    setReset,
    waits: node?.linkWaits ?? null,
    behind: node?.linkBehind ?? null,
    release: () => asked({ do: 'release', node: nodeId }),
    commit: async (to) => {
      const keep = came.filter(({ stays }) => stays || to === 'link-edit').map(({ person }) => person)
      const answer = await asked({ do: 'link', node: nodeId, to, keep, ...(reset ? { reset: true as const } : {}) })
      if (answer.ok) setReset(false)
      return answer
    },
  }
}

/** The node's link, for the press that copies or opens it, or why there is none. */
export async function readLink(nodeId: string): Promise<{ link: string } | { failure: string }> {
  const answer = await asked({ do: 'copy-link', node: nodeId })
  if (!answer.ok) return { failure: networkFailure(answer.reason) }
  return answer.link === undefined ? { failure: networkFailure('failed') } : { link: answer.link }
}

/** Who besides its people a node is open to, as someone in it who doesn't own it is told. */
export type OpenTo = { everyone: NonNullable<SharedNodeDetails['everyone']>; link?: undefined } | { link: Exclude<LinkSetting, 'people'> }

/** Whether `to` is one of the two choices by link. */
export const isByLink = (to: NodeAudience): to is Exclude<LinkSetting, 'people'> => to === 'link-view' || to === 'link-edit'
