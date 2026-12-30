// The step a node's owner leaves when they end its sharing (docs/plans/network.md, rule 20: "Undo brings the node
// and its sharing back"): people taken out of it, its sharing stopped, or the node deleted, which stops sharing it.
// Undo shares the node again with the people it was shared with, each as they were, after bringing it back from the
// Trash where the step sent it there. Whoever kept a copy has it live again once their Aleph hears of it. Redo ends
// the sharing again. Sharing goes through the sharing service, which signs each change, and says in a toast when it
// refuses one.

import type { NetworkAction, NetworkAnswer } from '@aleph/shared'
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

export async function applyEndSharing(svc: { restoreBlock(id: string): Promise<unknown> }, cmd: EndSharing, dir: 'undo' | 'redo'): Promise<void> {
  const { node, how, people } = cmd
  if (dir === 'redo') {
    if (how !== 'remove') {
      await took({ do: 'stop', node, ...(how === 'delete' ? { trash: true as const } : {}) }, NOT_ENDED_AGAIN)
      return
    }
    for (const { person } of people) if (!(await took({ do: 'remove', node, person }, NOT_ENDED_AGAIN))) return
    return
  }
  if (how === 'delete') await svc.restoreBlock(node)
  for (const { person, role } of people) if (!(await took({ do: 'share', node, person, role }, NOT_SHARED_AGAIN))) return
}
