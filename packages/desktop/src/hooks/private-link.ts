// A node's private link opened from the Join window (docs/plans/
// network-2-links.md, 2b), and what follows a node that landed, however it was
// asked for. `useJoinDialog` holds what the window shows of it.

import type { NetworkAction, NetworkAnswer, PrivateLink } from '@aleph/shared'
import { openUrl } from '../lib/ipc.js'
import { linkFailure } from '../lib/link-open-words.js'
import { answerFailure } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { joinedToast } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { nodeName } from './useShareDialog.js'

type Refused = Extract<NetworkAnswer, { ok: false }>

/** What a private link that opened no node here offers in its place: the browser, or the owner's invitation that waits for this person. */
export interface JoinNext {
  way: 'browser' | 'accept'
  /** Why it came to nothing, or null once it is done. */
  go: () => Promise<string | null>
}

/** Why a link opened no node here, with the way on where there is one. */
export interface LinkRefused {
  line: string
  next: JoinNext | null
}

/** The rooms this window asked to join, so it is the one that says they landed. */
export const askedRooms = new Set<string>()

/** The toast for a node that landed, and its page. */
export async function welcome(nodeId: string, open: (node: string) => void): Promise<void> {
  const held = windowSharedNodes().detailsOf(nodeId)
  const name = await nodeName(nodeId)
  showToast(joinedToast(name, held?.members.find((member) => member.person === held.owner)?.name))
  open(nodeId)
}

/** Asks for `node` with `action`, and goes to it. The answer, where it brought none. */
async function fetchNode(action: NetworkAction, node: string, open: (node: string) => void): Promise<Refused | null> {
  const isHere = (): boolean => windowSharedNodes().detailsOf(node) !== undefined
  const wasHere = isHere()
  const answer = await shareIpc.network(action)
  if (!answer.ok) return answer
  // A node that was here before is no news. One that waits may have landed while its answer was on the way, and then no later change says so.
  if (answer.node !== undefined && wasHere) open(answer.node)
  else if (answer.node !== undefined || (!wasHere && isHere())) await welcome(answer.node ?? node, open)
  else if (answer.joining !== undefined) askedRooms.add(answer.joining)
  return null
}

/** Opens the node `link` is for. Null once it is open or on its way, or the person stopped waiting for it. */
export async function openByLink(link: PrivateLink, open: (node: string) => void): Promise<LinkRefused | null> {
  const refused = await fetchNode({ do: 'open-link', link: link.address }, link.node, open)
  if (refused === null || refused.reason === 'cancelled') return null
  return { line: linkFailure(refused, link), next: wayOn(refused, link, open) }
}

function wayOn({ reason, from, invited }: Refused, link: PrivateLink, open: (node: string) => void): JoinNext | null {
  if (from !== undefined && invited !== undefined) {
    const accept = async (): Promise<string | null> => {
      const refused = await fetchNode({ do: 'accept', room: invited, from: from.person }, link.node, open)
      return refused === null ? null : answerFailure(refused.reason)
    }
    return { way: 'accept', go: accept }
  }
  if (reason !== 'link-views') return null
  return { way: 'browser', go: () => openUrl(link.address).then(() => null) }
}
