// Every sentence a page says (the N3 plan's section 4.10), written to `docs/voice-and-words.md`.

import { contentToPlainText } from '@aleph/shared'
import { html, type Html } from './html.js'

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The day of a time as a document writes it, in UTC, such as `23 December 2026`. */
const dayOf = (stamp: string): string => DATE.format(new Date(stamp))

export const handleOf = (name: string, domain: string): string => `@${name}@${domain}`

/** Under a node. `who` is the handle, after the author's name when they show one. */
export const publishedBy = (who: string | Html, publishedAt: string): Html => html`Published by ${who} on ${dayOf(publishedAt)}.`

export const AS_JSON = 'This node as JSON'

/** The links under a node with more rows than one page holds. */
export const NEXT_ROWS = 'Show the next rows'
export const FIRST_ROWS = 'Show the first rows'

/** In the place of the rows a page left out under one of its rows. */
export const OPEN_TO_SEE = 'Open this node to see what’s under it'

export const unpublished = (unpublishedAt: string): string => `This node is no longer published. Its author unpublished it on ${dayOf(unpublishedAt)}.`

export const WITHHELD =
  'This node can’t be shown at the moment. It was published from a computer its author has since removed from their devices, and it will be back when they publish it again.'

/** Whoever reads it isn't told why: the reason is written to the author. */
export const takenDown = (domain: string, takenDownAt: string): string =>
  `This node isn’t available. The people who run ${domain} took it down on ${dayOf(takenDownAt)}.`

export const NO_NODE = 'There’s no published node at this address.'

export const noName = (name: string, domain: string): string => `Nobody on ${domain} goes by @${name}.`

export const renamed = (former: string, current: string, domain: string): string => `@${former} now goes by @${current} on ${domain}.`

export const OPEN_NODE = 'Open the node'

export const gone = (name: string, domain: string): string => `@${name} is no longer on ${domain}.`

export const movedTo = (place: string | Html): Html => html`They’ve moved to ${place}.`

// The page of a private link. `who` is the handle of whoever shares the node.

export const OPENING = 'Opening the node…'

/** The page with scripts turned off, which can't know whether its address is a private link's. */
export const NEEDS_SCRIPT = 'If you came here by a private link, turn on JavaScript to read the node, or open the link in Aleph.'

/** Also said where the node is gone: the instance doesn't tell the two apart. */
export const forNamed = (who: string): string =>
  `This link leads to a node from ${who} that only the people they chose can open. If you’re one of them, open it in Aleph.`

export const toEdit = (who: string): string => `${who} shares this node with anyone who has the link, to read and to edit. Open it in Aleph.`

export const wasReset = (who: string): string => `This link no longer opens the node. ${who} made a new one, so ask them for it.`

export const CANT_UNLOCK = 'This browser can’t unlock a private link. Update it, or open the link in Aleph.'

export const olderCopy = (domain: string): string =>
  `${domain} sent an older copy of this node than the one this browser has opened before, so it isn’t shown. Try again later.`

export const failedChecks = (domain: string, who: string): string =>
  `What ${domain} sent for this link isn’t what ${who} signed, so it isn’t shown. Let them know, and try again later.`

export const noAnswer = (domain: string): string => `${domain} didn’t answer. Check your connection, then reload the page.`

export const sharedBy = (who: string | Html, releasedAt: string): Html => html`Shared by ${who} with a private link. Released on ${dayOf(releasedAt)}.`

const CLOCK: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }

/** Under a node a link lets people edit. `whose` is the name of the person whose Aleph sent the copy, null for one who gave none. The time is the reader's own, with its day on any day but this one. */
export function asItWas(who: string | Html, madeAt: string, whose: string | null, now = new Date()): Html {
  const made = new Date(madeAt)
  const clock = new Intl.DateTimeFormat('en-GB', CLOCK).format(made)
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const when = day.format(made) === day.format(now) ? clock : `${clock} on ${day.format(made)}`
  const from = whose === null ? '' : html`, from <bdi>${whose}</bdi>’s Aleph`
  return html`Shared by ${who} with a private link, to read and to edit. This is the node as it was at ${when}${from}. To edit it, open it in Aleph.`
}

export const OPEN_IN_ALEPH = 'Open in Aleph'

export const getAleph = (place: string | Html): Html => html`Don’t have Aleph? Get it at ${place}.`

export const PROPERTIES = 'Properties'
export const DONE = 'Done'
export const NOT_DONE = 'Not done'
export const YES = 'Yes'
export const NO = 'No'

const TITLE_CHARS = 70
const PREVIEW_CHARS = 160

/** A text as a title says it: plain, and cut by code points, so that no character is halved. The first slice bounds the work. */
export const cutText = (content: string, most = TITLE_CHARS): string =>
  Array.from(contentToPlainText(content).slice(0, most * 2))
    .slice(0, most)
    .join('')

/** What a screen reader calls the control that folds what is under a row. */
export const under = (text: string): string => `Under ${text}`

/** What a chat app shows under a link's title: the node's note, or else its first row's text, on one line. */
export const preview = (note: string | undefined, firstRow: string | undefined): string =>
  (note === undefined ? cutText(firstRow ?? '', PREVIEW_CHARS) : Array.from(note).slice(0, PREVIEW_CHARS).join('')).replace(/\s+/g, ' ').trim()
