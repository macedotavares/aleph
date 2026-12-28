// Every string of other people's published nodes (docs/plans/n5-remote-nodes.md,
// 4.8), passed through the UX copy guide (docs/voice-and-words.md): the mark's
// tooltip, the line under a row for each state, the lines under a node's rows,
// the toolbar and the menu, the toasts of Check for changes and of a paste
// that failed, and Settings › Previews. The components draw them. Numbers come
// from `remote-limits.ts`, so a changed limit changes its words; a day is
// named as the Calendar names it, and an instance's domain and an author's
// name come from the answer.

import { DEPTH_MOST, NODE_BLOCKS_MOST, TREE_READ_MOST, type RemoteFailure, type RemoteHead, type RemoteResolved, type RemoteState } from '@aleph/shared'
import { dayName } from './device-line.js'
import { keyInFours } from './identity-words.js'
import { identityLine } from './published-words.js'
import { digits } from './status-words.js'

// Made once, as lib/device-line.ts's.
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const sameDay = (a: Date, b: Date): boolean => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** A moment as a sentence ends with it: "at 14:05" today, "on Thursday, 24 December" on another day. */
function when(at: number, now: number): string {
  const date = new Date(at)
  return sameDay(date, new Date(now)) ? `at ${clock.format(date)}` : `on ${dayName(date, new Date(now))}`
}

/** A moment after "since": "14:05" today, "Thursday, 24 December" on another day. */
function since(at: number, now: number): string {
  const date = new Date(at)
  return sameDay(date, new Date(now)) ? clock.format(date) : dayName(date, new Date(now))
}

/** When the copy shown was read: "Read 3 minutes ago.", and past a day "Read on Thursday, 24 December." */
export function readAgo(readAt: number, now: number): string {
  const gone = Math.max(0, now - readAt)
  if (gone < MINUTE_MS) return 'Read a moment ago.'
  if (gone < HOUR_MS) {
    const minutes = Math.floor(gone / MINUTE_MS)
    return `Read ${digits(minutes)} ${minutes === 1 ? 'minute' : 'minutes'} ago.`
  }
  if (gone < DAY_MS) {
    const hours = Math.floor(gone / HOUR_MS)
    return `Read ${digits(hours)} ${hours === 1 ? 'hour' : 'hours'} ago.`
  }
  return `Read on ${dayName(new Date(readAt), new Date(now))}.`
}

/** What a head's words are made of. */
interface Facts {
  /** The instance asked, at the start of a sentence or inside one, as written. */
  where: string
  /** The author's name, their handle when the card has none, and "Its author" when neither is kept. */
  Who: string
  who: string
  /** The day of an unpublishing or a leaving, with " on " before it, or nothing. */
  on: string
  /** When the copy shown was read, or null with no copy. */
  readAt: number | null
  now: number
}

function factsOf(head: RemoteHead, now: number): Facts {
  const author = head.author
  const named = author?.name ?? (author?.handle == null ? null : `@${author.handle}`)
  const day = head.since === undefined ? Number.NaN : Date.parse(head.since)
  return {
    where: author?.domain ?? head.reference.domain,
    Who: named ?? 'Its author',
    who: named ?? 'its author',
    on: Number.isNaN(day) ? '' : ` on ${dayName(new Date(day), new Date(now))}`,
    readAt: head.row === null ? null : head.readAt,
    now,
  }
}

/** After why, under a copy the reader keeps of a node its author stopped sharing. */
const FROZEN = 'This copy no longer changes.'

/** The line under a row for each state, or null for a state that draws the node as it is (or the web link it was). */
const STATE_LINES: Record<RemoteState, (facts: Facts) => string | null> = {
  reading: () => null,
  shown: () => null,
  'not-allowed': () => null,
  unreachable: ({ where, readAt, now }) =>
    readAt === null
      ? `${where} didn’t answer, so this node can’t be read yet. Aleph tries again when you come back to this page.`
      : `${where} didn’t answer. This is the copy read ${when(readAt, now)}.`,
  unpublished: ({ Who, on, readAt }) => (readAt === null ? `${Who} unpublished this node${on}.` : `${Who} stopped sharing this node${on}. ${FROZEN}`),
  withheld: ({ where }) => `${where} holds this node back, because the computer that signed it was removed from its author’s devices.`,
  left: ({ Who, where, on, readAt }) => `${Who} left ${where}${on}.${readAt === null ? '' : ` ${FROZEN}`}`,
  unchecked: () => 'This node’s signature doesn’t match its author’s key, so Aleph doesn’t show it.',
  removed: () => 'The computer that signed this node was removed from its author’s devices, so Aleph doesn’t show it.',
  newer: () => 'This node is written in a newer form than this Aleph reads. Update Aleph to read it.',
  missing: ({ where }) => `${where} has no node at this address.`,
  'not-instance': ({ where }) => `${where} didn’t answer as an Aleph instance.`,
  'too-large': () => 'This node is too large for Aleph to show. Open the link to read it.',
  'too-many-signers': () => 'This node’s author signs with more computers than Aleph checks, so Aleph doesn’t show it.',
}

/** The line under a row that is the node, or null when its state draws the node. */
export const stateLine = (head: RemoteHead, now: number): string | null => STATE_LINES[head.state](factsOf(head, now))

/** The mark's tooltip: who wrote the node and when it was read, where it moved from, or while reading, where from. */
export function markTip(head: RemoteHead, now: number): string {
  const facts = factsOf(head, now)
  if (head.state === 'reading') return `Reading from ${facts.where}…`
  const author = head.author
  if (author === null) return stateLine(head, now) ?? `From ${facts.where}.`
  const by = author.handle === null ? (author.name ?? keyInFours(head.reference.author)) : identityLine(author.name, author.handle, author.domain)
  const parts = [`By ${by}.`]
  if (author.movedFrom !== undefined) parts.push(`Moved from ${author.movedFrom}.`)
  else if (head.state === 'shown' && head.readAt !== null) parts.push(readAgo(head.readAt, now))
  const line = stateLine(head, now)
  if (line !== null) parts.push(line)
  return parts.join(' ')
}

/** The lines under a node's rows, each sending the reader to the public page for the rest. */
export const OVER = {
  /** The instance's answer was cut at the most one read takes. */
  answer: `Aleph reads ${digits(TREE_READ_MOST)} nodes at a time. Open the link for the rest.`,
  /** The reader's Aleph stopped keeping this node's rows. */
  kept: `Aleph keeps ${digits(NODE_BLOCKS_MOST)} nodes of one published node. Open the link for the rest.`,
  /** The rows went deeper than Aleph draws. */
  depth: `Aleph shows ${digits(DEPTH_MOST)} levels of a published node. Open the link for the rest.`,
}

/** The hover of a row's text or note that was cut at `most` characters. */
export const cutHint = (most: number): string => `Aleph shows the first ${digits(most)} characters. Open the link for the rest.`

/** The last tag chip, counting the tags past those drawn. */
export const moreTags = (count: number): string => `${digits(count)} more`

/** The toolbar's and the menu's entries on a reference. */
export const MENU = {
  open: 'Open link',
  copy: 'Copy address',
  show: 'Show node',
  hide: 'Hide node',
  check: 'Check for changes',
  updateName: 'Update name',
  read: 'Read as a node',
  remove: 'Remove link',
}

/** The toasts of Check for changes, one phrase each, so they take no full stop. */
export const CHECKED = {
  /** Nothing new since the copy read at `readAt`. */
  same: (readAt: number, now: number): string => `No changes since ${since(readAt, now)}`,
  /** A new copy was read. */
  changed: (head: RemoteHead, now: number): string => `Read ${factsOf(head, now).who}’s changes`,
  /** A second press inside the time between two checks. */
  again: 'Aleph checked this node a moment ago',
}

/** What a failed paste, typed form or Read as a node is told, by the failure, after "Couldn’t read that address as a node:". */
const FAILURES: Record<RemoteFailure, (where: string, handle: string | null) => string> = {
  'not-an-address': () => 'it isn’t the address of a published node.',
  unreachable: (where) => `${where} didn’t answer.`,
  'not-instance': (where) => `${where} didn’t answer as an Aleph instance.`,
  'no-name': (where, handle) => (handle === null ? `${where} has no author by that name.` : `${where} has no author named ${handle}.`),
  missing: (where) => `${where} has no node there.`,
  unpublished: () => 'its author unpublished it.',
  withheld: (where) => `${where} holds it back, because the computer that signed it was removed from its author’s devices.`,
  left: (where) => `its author left ${where}.`,
  unchecked: () => 'its signature doesn’t match its author’s key.',
  removed: () => 'the computer that signed it was removed from its author’s devices.',
  newer: () => 'it’s written in a newer form than this Aleph reads. Update Aleph to read it.',
  'too-large': () => 'it’s too large for Aleph to show.',
}

/** The toast of a text that didn't become a reference. */
export const resolveFailure = (resolved: Extract<RemoteResolved, { ok: false }>): string =>
  `Couldn’t read that address as a node: ${FAILURES[resolved.failure](resolved.domain ?? 'its instance', resolved.handle)}`

/** The `@` list's row for a typed reference, made from what the reader typed. */
export const typedRow = (handle: string, domain: string): string => `@${handle}’s node at ${domain}`

/** Settings › Previews: the group of instances, under the sites. Each row's label is the instance's domain. */
export const INSTANCES = {
  group: 'Instances',
  help: 'Aleph reads other people’s published nodes from these instances. Each time you look at one, its instance learns your IP address, which node you asked for and when.',
  /** An instance's switch in Cmd+K and to a screen reader, turned on and off. */
  on: (domain: string): string => `Read published nodes from ${domain}`,
  off: (domain: string): string => `Stop reading published nodes from ${domain}`,
}

/** What a screen reader names the nodes under a published node, and its properties. */
export const GROUPS = {
  nodes: 'Nodes under this published node',
  fields: 'Properties of this published node',
}
