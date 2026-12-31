// The step a node's owner leaves when they end its sharing (docs/plans/network.md, rule 20: "Undo brings the node
// and its sharing back"): people taken out of it, its sharing stopped, or the node deleted, which stops sharing it.
// Undo shares the node again with the people it was shared with, each as they were, after bringing it back from the
// Trash where the step sent it there. Redo ends the sharing again. Sharing goes through the sharing service, which
// signs each change, and says in a toast when it refuses one.
//
// An Undo of a stop or a delete while its toast still shows takes the stop back before anyone heard of it
// (`lib/held-stop.ts`): the node is shared again in its own room, with everyone in it. Once the toast has closed, the
// stop has reached them and each keeps a copy of their own, so the Undo shares the node anew, and it reaches them as
// a new share beside that copy.

import type { NetworkAction, NetworkAnswer } from '@aleph/shared'
import { takeBackStop } from '../../lib/held-stop.js'
import { shareIpc } from '../../lib/shared-ipc.js'
import { showToast } from '../../lib/toast.js'
import type { Command } from './types.js'

type EndSharing = Extract<Command, { kind: 'endSharing' }>

/** What Undo says when the sharing service wouldn't share the node again, and Redo when it wouldn't end it. */
const NOT_SHARED_AGAIN = 'Aleph couldn’t share the node again. Choose Share… in its menu.'
const NOT_ENDED_AGAIN = 'Aleph couldn’t stop sharing the node. Choose Share… in its menu.'

/** `action`, and whether the sharing service took it. A refusal is said in a toast, and the step goes on to the other stack as any does. */
async function took(action: NetworkAction, otherwise: string): Promise<boolean> {
  const answer = await shareIpc.network(action).catch((): NetworkAnswer => {
    // why: a call the main process threw at reads as one it refused, and the toast below says so.
    return { ok: false, reason: 'failed' }
  })
  // In the node already: another window shared it with them meanwhile.
  const ok = answer.ok || (action.do === 'share' && answer.reason === 'already-member')
  if (!ok) showToast(otherwise, [], { failed: true })
  return ok
}

/** Undo: the node back from the Trash where the step sent it, then its stop taken back while its toast shows, or the node shared anew. */
async function undo(svc: { restoreBlock(id: string): Promise<unknown> }, { node, how, people }: EndSharing): Promise<void> {
  if (how === 'delete') await svc.restoreBlock(node)
  if (how !== 'remove' && (await takeBackStop(node))) return
  for (const { person, role } of people) if (!(await took({ do: 'share', node, person, role }, NOT_SHARED_AGAIN))) return
}

export async function applyEndSharing(svc: { restoreBlock(id: string): Promise<unknown> }, cmd: EndSharing, dir: 'undo' | 'redo'): Promise<void> {
  const { node, how, people } = cmd
  if (dir === 'undo') {
    await undo(svc, cmd)
    return
  }
  if (how !== 'remove') {
    await took({ do: 'stop', node, ...(how === 'delete' ? { trash: true as const } : {}) }, NOT_ENDED_AGAIN)
    return
  }
  for (const { person } of people) if (!(await took({ do: 'remove', node, person }, NOT_ENDED_AGAIN))) return
}
