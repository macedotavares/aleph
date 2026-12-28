// The words of the Share and Join windows and of what follows them
// (docs/plans/shared-node.md, step 9), in one place so the windows, the toast
// and the tests read them alike.

import { linkPage, parseInviteLink, type IdentityView, type SharedJoin, type SharingFailure } from '@aleph/shared'

export const NAME_LABEL = 'Your name, as others see it'
/** A public node's address that nothing answers for. */
export const PAGE_AWAY = 'There is no public node at that address now, or its instance doesn’t answer.'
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

/** Whose Aleph answers a request, by the most known of them. */
const whose = ({ inviter, from }: Pick<SharedJoin, 'inviter' | 'from'>): string => inviter ?? from ?? 'the other person'
const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1)

/** What a request to open a node stands at: it waits, here or for the network, or nobody will answer it. */
export function joinLine(join: SharedJoin): string {
  const who = whose(join)
  if (join.state === 'used') return `This link no longer opens the node. Ask ${who} to share it with you.`
  if (join.state === 'ended') return `${sentence(who)}’s Aleph didn’t answer in seven days. Paste the link again to ask once more.`
  if (!join.online) return 'Aleph can’t reach the node’s instance now. It asks again by itself.'
  return `Waiting for ${who}’s Aleph to answer…`
}

/** The window a click on a link opens: whose node it is, and what opening it tells them. */
export const openTitle = (label: string): string => `Open ${label.replace(/^A /u, 'a ')}?`
export const OPEN_BODY = 'Its owner’s Aleph lets you in, and everyone in the node sees your name.'
export const NAME_BODY = 'Everyone in the node sees your name. You can change it in Settings.'

/** Network's group of the links that wait. */
export const WAITING_LINKS = 'Links you opened'

/** A node came to the row its link was pasted on, after a while. */
export const landedAtRow = (name: string): string => `${name === '' ? 'The shared node' : name} is on the row where you pasted its link`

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
  return 'Aleph couldn’t send your request. Try again.'
}

/** A node known by whose it is alone: "@ana’s node". */
export const nodeOf = (from: string | undefined): string => (from === undefined ? 'A shared node' : `${from}’s node`)

/** What a shared node's link reads as before its name is known, in place of an address that holds its secret: "@ana’s node"; null for any other address. */
export function sharedLinkLabel(address: string): string | null {
  if (parseInviteLink(address) === null) return null
  const page = linkPage(address)
  return nodeOf(page === null ? undefined : `@${page.handle}`)
}
