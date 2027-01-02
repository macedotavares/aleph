// The words the Join window says of a private link that opened no node here
// (docs/plans/network-2-links.md, 2b), and of a join that waits for its relay.
// The page of the link says the same things in a browser
// (`packages/api/src/pages/words.ts`).

import type { NetworkAnswer, PrivateLink, SharedJoin } from '@aleph/shared'
import { ACCEPT, personName } from './network-words.js'

type Refused = Extract<NetworkAnswer, { ok: false }>

export const OPEN_IN_BROWSER = 'Open in browser'
export const ACCEPT_INVITATION = ACCEPT
export const STOP_WAITING = 'Stop waiting'

const TRY_AGAIN = 'Aleph couldn’t open this link. Try again.'

/** Why `link` opened no node, and what the person can do next. */
export function linkFailure({ reason, from, invited }: Refused, link: PrivateLink): string {
  const { domain, handle } = link
  const who = from === undefined ? `@${handle}@${domain}` : personName(from)
  switch (reason) {
    case 'link-views':
      return invited === undefined
        ? `This link is for reading. You can read the node in your browser, or ask ${who} to let you edit it.`
        : `This link is for reading, and ${who} has also shared the node with you. Accept it to open it here.`
    case 'link-nothing':
      return invited === undefined
        ? `Only the people ${who} chose can open this node, or ${who} no longer shares it. Ask them to share it with you.`
        : `${who} has shared this node with you. Accept it to open it here.`
    case 'link-reset':
      return `This link no longer opens the node. ${who} made a new one, so ask them for it.`
    case 'link-taken-down':
      return `This node isn’t available, because the people who run ${domain} took it down. Ask ${who} about it.`
    case 'link-older':
      return `${domain} sent an older copy of this link than the one Aleph has seen before, so Aleph didn’t open it. Try again later.`
    case 'link-refused':
      return `What ${domain} sent for this link isn’t what ${who} signed, so Aleph didn’t open it. Let them know, and try again later.`
    case 'link-ended':
      return `This link no longer lets people into the node. Ask ${who} to share it with you.`
    case 'link-changed':
      return `${who} changed this link as you opened it. Try again in a moment.`
    case 'link-full':
      return `This node has no room for another person. Ask ${who} to make some.`
    case 'nobody':
    case 'bad-handle':
      return `Nobody on ${domain} goes by @${handle}. Ask whoever sent you the link for a new one.`
    case 'yourself':
      return 'This is your own link, to a node that isn’t on this computer.'
    case 'instance-away':
      return `${domain} didn’t answer. Check your connection, then try again.`
    default:
      return TRY_AGAIN
  }
}

/** A join by a link whose node isn't here yet. */
export const linkWaiting = ({ inviter }: Pick<SharedJoin, 'inviter'>): string =>
  `Waiting for the relay to send the node${inviter === undefined ? '' : ` from ${inviter}`}… It opens here once it arrives, and you can close this window.`

/** A join by a link the relay refused while nobody was waiting for it. */
export const linkClosed = ({ inviter }: Pick<SharedJoin, 'inviter'>): string =>
  `You didn’t get into the node${inviter === undefined ? '' : ` from ${inviter}`}, because its link no longer lets people in. Ask them to share it with you.`
