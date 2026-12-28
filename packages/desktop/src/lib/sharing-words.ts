// The words of the Share and Join windows and of what follows them
// (docs/plans/shared-node.md, step 9), in one place so the windows, the toast
// and the tests read them alike.

import { parseInviteLink, type IdentityView, type SharingFailure } from '@aleph/shared'

export const NAME_LABEL = 'Your name, as others see it'
/** A public node's address that nothing answers for. */
export const PAGE_AWAY = 'There is no public node at that address now, or its instance doesn’t answer.'
export const LINK_PLACEHOLDER = 'Paste the link…'
export const JOIN_PALETTE = 'Open a link to a node…'
const NO_RELAY_LINE = 'Add a relay in Settings › Sharing before you share.'
export const BAD_RELAY_LINE = 'Aleph can’t use that address. A relay’s address starts with wss://, or with ws:// on this computer or a .local name.'

/** The title of the Share window: the node by its name, or as "this node" while it has none. */
export const shareTitle = (name: string): string => `Share ${name === '' ? 'this node' : name}`

/**
 * Why this computer's identity can't sign for a share or a join, or null when
 * it can. A share asks for a checked recovery sheet, since the sheet is how a
 * node's owner is brought back (D23); a join doesn't.
 */
export function identityLine(view: IdentityView, doing: 'share' | 'join'): string | null {
  const before = doing === 'share' ? 'before you share' : 'before you join'
  if (!view.available) return null
  if (view.status === 'none') return `Set up your identity in Settings › Identity ${before}.`
  if (view.status !== 'ready') return 'Aleph can’t use your key on this computer. Settings › Identity says why.'
  if (view.keyStore === 'passphrase' && view.locked) return `Unlock your key in Settings › Identity ${before}.`
  if (doing === 'share' && !view.sheetConfirmed) return 'Check your recovery sheet in Settings › Identity before you share.'
  return null
}

export const waitingLine = (inviter: string | undefined): string =>
  inviter === undefined ? 'Waiting for the other person’s Aleph to answer…' : `Waiting for ${inviter}’s Aleph to answer…`

/** A link pasted alone on a row, while the other person's Aleph hasn't answered. */
export const WAITING_AT_ROW = 'The node comes to this row once the other person’s Aleph answers'

/** What became of a request nobody will answer. */
export function endedLine(state: 'used' | 'ended', inviter: string | undefined): string {
  const ask = `Ask ${inviter ?? 'the person who invited you'} for a new one.`
  return state === 'used' ? `This invitation was used already. ${ask}` : `This invitation ended after seven days. ${ask}`
}

export const joinedToast = (name: string, owner: string | undefined): string =>
  `${name === '' ? 'A shared node' : name} is in Network, shared by ${owner ?? 'someone'}`

/** Why sharing a node, or making its link, didn't happen; null where the window says it otherwise, or there is nothing to say. */
export function shareFailure(reason: SharingFailure, step: 'name' | 'share' | 'invite' | 'cancel'): string | null {
  // A share of many nodes the person stopped: its status line says that nothing changed.
  // The window's own line says the relay can't be reached, and the node stayed unshared.
  if ((reason as string) === 'cancelled' || reason === 'sheet-unconfirmed' || reason === 'unreachable') return null
  if (reason === 'not-shareable') return 'This node can’t be shared.'
  if (reason === 'not-found') return step === 'cancel' ? 'That invitation was used or cancelled already.' : 'This node is no longer here.'
  if (reason === 'already-shared') return 'This node is inside a shared node.'
  if (reason === 'no-relay') return step === 'share' ? NO_RELAY_LINE : null
  if (step === 'name') return 'Aleph couldn’t keep your name. Try again.'
  if (step === 'share') return 'Aleph couldn’t share this node. Try again.'
  if (step === 'invite') return 'Aleph couldn’t make an invitation link. Try again.'
  return 'Aleph couldn’t cancel the invitation. Try again.'
}

/** Why a request to join wasn't sent. */
export function joinFailure(reason: SharingFailure): string {
  if (reason === 'bad-link') return 'That isn’t a link to a shared node.'
  if (reason === 'already-member') return 'You’re in this shared node already.'
  return 'Aleph couldn’t send your request. Try again.'
}

/** What a shared node's link reads as in a sentence, in place of an address that holds its secret: "@ana’s node"; null for any other address. */
export function sharedLinkLabel(address: string): string | null {
  if (parseInviteLink(address) === null) return null
  const handle = /\/@([^/#]+)\//u.exec(address)?.[1]
  return handle === undefined ? 'A shared node' : `@${handle}’s node`
}
