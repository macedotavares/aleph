// What the question before a node's sharing ends reads and does (`components/EndSharingDialog.tsx`;
// docs/plans/shared-node.md, SN4 step 3): its words, from who is in the node as the question opens, and the press that
// asks the sharing service and leaves the owner's step in the undo history (`services/history/end-sharing-step.ts`).
// A leave leaves no step: only the owner brings someone back. The owner's stop, and their delete, reach the others only
// once the toast that says it is done has closed (`lib/held-stop.ts`), so an Undo while it shows changes nothing for them.

import { useEffect, useState } from 'react'
import type { NetworkAction, NetworkAnswer, NodeMember, SharedNodeDetails } from '@aleph/shared'
import { holdStop } from '../lib/held-stop.js'
import { RESET } from '../lib/link-words.js'
import { endingFailure, endingWords, fullHandle } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showShare, type EndingAsked } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { historyStore } from '../services/history/index.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { leavingByChoice } from './useViewOnlyNotice.js'

const nameOf = (member: NodeMember | undefined): string => member?.name ?? (member === undefined ? null : fullHandle(member)) ?? 'Someone without a name'

/** What the main process is asked, and the people the step Undo reverses shares with again, for `asked` in a node that holds `others` beside its owner. */
function workOf(asked: EndingAsked, others: readonly NodeMember[], reset: boolean): { action: NetworkAction; people: readonly NodeMember[] } {
  const { node } = asked
  if (asked.how === 'remove')
    return {
      action: { do: 'remove', node, person: asked.person, ...(reset ? { reset: true as const } : {}) },
      people: others.filter(({ person }) => person === asked.person),
    }
  if (asked.how === 'leave') return { action: { do: 'leave', node }, people: [] }
  return { action: { do: 'stop', node, hold: true, ...(asked.how === 'delete' ? { trash: true as const } : {}) }, people: others }
}

export interface EndSharing {
  words: ReturnType<typeof endingWords>
  /** Someone is removed while the node's link is open, which would let them back in: what the question says of it, and whether the link goes too. Null otherwise. */
  link: { line: string; reset: boolean; setReset: (reset: boolean) => void } | null
  /** The press was made, and its answer hasn't come. */
  busy: boolean
  confirm: () => void
  /** The way back: the Share window, or nothing for a delete, which was asked from a row. */
  back: () => void
}

/** Null for a node that isn't shared as the question opens. `onLeft` hears a leave that happened, with the copy this person keeps. */
export function useEndSharing(asked: EndingAsked, onClose: () => void, onLeft: (copy: string | null) => void): EndSharing | null {
  // Read once, as the question opens: the node goes from the store as the answer lands.
  const [details] = useState<SharedNodeDetails | undefined>(() => windowSharedNodes().detailsOf(asked.node))
  const [busy, setBusy] = useState(false)
  const [reset, setReset] = useState(true)
  // A node that stopped being shared as the question was asked: there is nothing to ask.
  useEffect(() => {
    if (details === undefined) onClose()
  }, [details, onClose])
  if (details === undefined) return null
  const others = details.members.filter(({ person }) => person !== details.owner)
  const link = asked.how === 'remove' && details.link !== undefined ? { line: RESET.remove(asked.name), reset, setReset } : null
  const { action, people } = workOf(asked, others, link !== null && reset)
  const named = asked.how === 'remove' ? [asked.name] : others.map(nameOf)
  const words = endingWords(asked.how, details.title, named, nameOf(details.members.find(({ person }) => person === details.owner)))
  const back = () => {
    if (busy) return
    if (asked.how === 'delete') onClose()
    else showShare(asked.node)
  }
  const landed = (answer: NetworkAnswer) => {
    if (!answer.ok) {
      if (asked.how === 'leave') leavingByChoice(asked.node, false)
      showToast(endingFailure(answer.reason), [], { failed: true })
      if (asked.how === 'delete') onClose()
      else showShare(asked.node)
      return
    }
    if (asked.how !== 'leave')
      historyStore.record(
        'end-sharing',
        [{ kind: 'endSharing', node: asked.node, how: asked.how, people: people.map(({ person, role }) => ({ person, role })) }],
        asked.node,
      )
    // The toast is the stop's Undo notice: the others hear of the stop once it closes.
    if (action.do === 'stop') showToast(words.done, [], { left: holdStop(asked.node) })
    else showToast(words.done)
    if (asked.how === 'leave') onLeft(answer.copy ?? null)
    if (asked.how === 'delete') asked.done?.()
    if (asked.how === 'remove') showShare(asked.node)
    else onClose()
  }
  const confirm = () => {
    if (busy) return
    setBusy(true)
    if (asked.how === 'leave') leavingByChoice(asked.node)
    void shareIpc
      .network(action)
      .catch((): NetworkAnswer => {
        // why: a call the main process threw at reads as one it refused, and the toast says so.
        return { ok: false, reason: 'failed' }
      })
      .then(landed)
  }
  return { words, link, busy, confirm, back }
}
