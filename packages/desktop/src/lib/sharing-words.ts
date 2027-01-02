// The words of the Share and Join windows and of what follows them
// (docs/plans/shared-node.md, step 9), in one place so the windows, the toast
// and the tests read them alike.

import type { IdentityView, RelayApart, SharingFailure } from '@aleph/shared'
import { cutName } from './name-words.js'

export const SHARE_SENTENCE =
  'People you invite see this node and everything under it. Someone who joins by an invitation link can edit it, until you choose Can view. They keep a copy if they leave.'
export const NAME_LABEL = 'Your name, as others see it'
export const COPY_LABEL = 'Copy invitation link'
export const COPIED_TOAST = 'Invitation link copied'
export const INVITATION_LINE = 'Invitation · not used yet'
export const CANCEL_INVITATION = 'Cancel invitation'
export const LINK_LABEL = 'Link to the node'
export const LINK_PLACEHOLDER = 'Paste a link…'
export const JOIN_PALETTE = 'Join a shared node…'
export const NO_RELAY_LINE = 'Add a relay in Settings › Sharing before you share.'
export const BAD_RELAY_LINE = 'Aleph can’t use that address. A relay’s address starts with wss://, or with ws:// on this computer or a .local name.'

/** The title of the Share window: the node by its name, or as "this node" while it has none. */
export const shareTitle = (name: string): string => `Share ${name === '' ? 'this node' : name}`

/** The relay by its host, as the line names it. */
export function relayHost(relay: string): string {
  try {
    return new URL(relay).host
  } catch {
    // why: an address the app couldn't read is named as it is written.
    return relay
  }
}

export const unreachableLine = (relay: string): string => `Aleph can’t reach the relay at ${relayHost(relay)}. The link is ready once it does.`

/** Which of the two has to be updated before this Aleph and the relay at `relay` understand each other. */
export const apartLine = (relay: string, apart: RelayApart): string =>
  apart === 'aleph-older'
    ? `The relay at ${relayHost(relay)} needs a newer version of Aleph. Update Aleph on this computer to go on with shared nodes.`
    : `This Aleph needs a newer relay than the one at ${relayHost(relay)}. Whoever runs that relay has to update it before shared nodes can go on.`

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

/** After your own name in the list of who is in the node. */
export const YOU_NOTE = '(you)'
export const NO_NAME = 'Someone without a name'

/** You, in the same list, before you have a name. */
export const YOU = 'You'
/** After the name of someone the owner named, while nothing says they took the node. */
export const NOT_ACCEPTED_YET = '· Hasn’t accepted yet'
/** The same of several people, none of whom has (Network's By me). */
export const NONE_ACCEPTED_YET = '· Haven’t accepted yet'

/** What someone may do in the node, in the owner's choice of it and at a member's line. */
export const ROLE_LABELS = { edit: 'Can edit', view: 'Can view' } as const
/** The name of the owner's choice for `name`, for assistive technology. */
export const roleChoice = (name: string): string => `What ${name} can do`

/** At the end of a line nobody chooses at: whether the node is theirs, or what they may do. */
export const memberStanding = (owner: boolean, role: 'edit' | 'view'): string => (owner ? 'Owner' : ROLE_LABELS[role])

/** Why Join asks someone new for a passphrase, on a computer with no key store. */
export const PASSPHRASE_WHY =
  'This computer has no key store Aleph can use, so choose a passphrase to lock your key with. Aleph asks for it once each time it starts.'

export const onlyOwnerLine = (name: string | undefined): string => `Only ${name ?? 'its owner'} can invite people.`

/** An owner's other computer, before the node's key reaches it from one that holds it (D23): the button stays off until it does. */
export const KEY_WAITING_LINE = 'Waiting for Aleph on your other computer… Once it’s open there, you can invite people from here too.'
/** A node another of the person's computers shared or joined, before this one holds its rows from the relay. */
export const NODE_WAITING_LINE = 'Getting this shared node from the relay… You’ll see who’s in it once it’s here.'

export const waitingLine = (inviter: string | undefined): string =>
  inviter === undefined ? 'Waiting for the other person’s Aleph to answer…' : `Waiting for ${inviter}’s Aleph to answer…`

/** What became of a request nobody will answer. */
export function endedLine(state: 'used' | 'ended', inviter: string | undefined): string {
  const ask = `Ask ${inviter ?? 'the person who invited you'} for a new one.`
  return state === 'used' ? `This invitation was used already. ${ask}` : `This invitation ended after seven days. ${ask}`
}

/** The toast once a node joined by its link has landed: it stands in Network alone, in no place of the person's outline (docs/plans/network.md, rule 13). */
export const joinedToast = (name: string, owner: string | undefined): string =>
  `Joined ${name === '' ? 'a shared node' : cutName(name)}${owner === undefined ? '' : ` from ${owner}`}. It’s in Network.`

/** Why sharing a node, or making its link, didn't happen; null where the window says it otherwise, or there is nothing to say. */
export function shareFailure(reason: SharingFailure, step: 'name' | 'share' | 'invite' | 'cancel'): string | null {
  // A share of many nodes the person stopped: its status line says that nothing changed.
  // The window's own line says the relay can't be reached, or which side has to be updated, and the node stayed unshared.
  if (reason === 'aleph-older' || reason === 'relay-older') return null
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
  if (reason === 'bad-link') return 'That isn’t a link Aleph can open. Paste an invitation link, or a node’s private link.'
  if (reason === 'already-member') return 'You’re in this shared node already.'
  return 'Aleph couldn’t send your request. Try again.'
}
