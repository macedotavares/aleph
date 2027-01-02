// Every string of a node everyone can view (docs/plans/n4-publish.md, 4.10 and
// 4.12; docs/plans/network-2-links.md, 2a step 4), passed through the UX copy
// guide (docs/voice-and-words.md): the Share window's Everyone else, the
// set-up, the question before a node stops being public, the toasts, the mark,
// Settings and Remove, the refusals, and the sentences that hold counts. A
// person shares a node with everyone and releases its later versions: no
// string says publish. The components draw them. An instance's domain is
// never written here: it comes from the answer.

import type { InstanceLimits, PublishedEntry, PublishFailure, TakenDown } from '@aleph/shared'
import { cutName } from './name-words.js'
import { digits } from './status-words.js'
import { formatBytes } from './byte-size.js'

/** The choice, and how a node stands once it is made. */
const CAN_VIEW = 'Everyone can view'

export const BUTTONS = {
  continue: 'Continue',
  cancel: 'Cancel',
  back: 'Back',
  close: 'Close',
  tryAgain: 'Try again',
  release: 'Release changes',
  releaseQuietly: 'Release quietly',
  takeDown: 'Stop sharing',
  takeDownAsk: 'Stop sharing…',
  share: 'Share…',
  stop: 'Stop',
  claim: 'Claim handle',
  claiming: 'Claiming…',
  checking: 'Checking…',
  copyKey: 'Copy key',
  copied: 'Copied',
  copyLink: 'Copy link',
  openInBrowser: 'Open in browser',
  keepPublic: 'Keep public',
  showMore: 'Show 20 more',
  removeAnyway: 'Remove anyway',
}

/** The toasts, one phrase each, so they take no full stop. */
export const TOASTS = {
  opened: (title: string): string => `Everyone can view “${cutName(title)}” now`,
  closed: (title: string): string => `“${cutName(title)}” is no longer public`,
  stillPublic: (title: string): string => `“${cutName(title)}” is still public`,
}

export const MARK = {
  inStep: 'Everyone can view this',
  changed: 'Everyone can view this. Readers don’t have your latest changes yet. Press to see and release them.',
  /** On a node the instance's operator took down, after its text. */
  takenDown: 'Taken down…',
  takenDownBy: (domain: string): string => `Taken down by ${domain}. Nobody can open it there.`,
}

/** "@ana@instance.test". */
export const handleLine = (handle: string, domain: string): string => `@${handle}@${domain}`
/** How readers see who published: "Ana Lima (@ana@instance.test)", or the handle alone with no name. */
export const identityLine = (name: string | null, handle: string, domain: string): string =>
  name === null || name === '' ? handleLine(handle, domain) : `${name} (${handleLine(handle, domain)})`

export const SETUP = {
  instanceTitle: 'Where do you want your handle?',
  instanceBody: 'People share with you by your handle, and an instance is the server that gives you one. Type the address of the one you want to use.',
  instanceLabel: 'Instance',
  handleTitle: 'What’s your handle?',
  handleBody: (domain: string): string =>
    `Your handle is your address on ${domain}, and it’s what people type to share with you. Use lowercase letters, digits and hyphens, 3 to 32 characters.`,
  handleLabel: 'Handle',
  handlePrefix: '@',
  handleSuffix: (domain: string): string => `@${domain}`,
  handleRule: 'Use lowercase letters, digits and hyphens, 3 to 32 characters, with a letter or digit first and last and no two hyphens in a row.',
  nameLabel: 'Name',
  nameHelp: 'Shown beside your handle, to anyone who types it. You can change it later or leave it empty.',
  alreadyTitle: (handle: string, domain: string): string => `You’re ${handleLine(handle, domain)}`,
  alreadyBody: (domain: string): string => `This identity already has a handle on ${domain}.`,
  closedTitle: (domain: string): string => `${domain} needs to add you first`,
}

/** The rule a refused display name is told (the Name field of the set-up and Settings). */
export const NAME_RULE = 'A name is 1 to 64 characters, with no @ and no line breaks.'

const nodes = (n: number): string => (n === 1 ? '1 node' : `${digits(n)} nodes`)
const under = (n: number): string => (n === 1 ? 'the node under it' : `the ${digits(n)} nodes under it`)

/** A list in words: up to three names, "and" before the last; past three, two and how many more. `count` is the whole list's size. */
function inWords(names: readonly string[], count: number = names.length): string {
  if (count > 3) return `${names.slice(0, 2).join(', ')} and ${digits(count - 2)} more`
  const last = names[names.length - 1] ?? ''
  return names.length < 2 ? last : `${names.slice(0, -1).join(', ')} and ${last}`
}

/** An address as a line shows it: no scheme, and a long id cut after four characters. */
export function shortAddress(address: string): string {
  const bare = address.replace(/^https?:\/\//, '')
  const slash = bare.lastIndexOf('/')
  const id = bare.slice(slash + 1)
  return id.length > 8 ? `${bare.slice(0, slash + 1)}${id.slice(0, 4)}…` : bare
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** A node the instance's operator took down (docs/plans/takedown.md), as its author's Share window tells it. */
export const takenDownLines = ({ domain, at, reason }: TakenDown): string[] => [
  `${domain} took this node down${at === null ? '' : ` on ${DAY.format(at)}`}, so nobody can open it there.`,
  `Its operator wrote: “${reason}”`,
  'You can’t release it again until they let it back. Your notes stay as they are.',
]

/** "3 nodes changed, 1 is new and 2 are no longer under it, so they stop being public": a count of zero left out. `goes` says what becomes of one that is gone, and of several. */
export function changesInWords({ changed, fresh, gone }: { changed: number; fresh: number; gone: number }, goes: readonly [string, string]): string {
  const parts: string[] = []
  // The first count named carries the noun.
  const named = (n: number): string => (parts.length === 0 ? nodes(n) : digits(n))
  if (changed > 0) parts.push(`${named(changed)} changed`)
  if (fresh > 0) parts.push(`${named(fresh)} ${fresh === 1 ? 'is' : 'are'} new`)
  if (gone > 0) parts.push(`${named(gone)} ${gone === 1 ? `is no longer under it, so ${goes[0]}` : `are no longer under it, so ${goes[1]}`}`)
  return parts.length === 0 ? '' : inWords(parts)
}

export const EVERYONE = {
  heading: 'Everyone else',
  /** Where nobody can be named in the node, a day of the Calendar. */
  headingAlone: 'Who can open it',
  noOne: 'No one',
  canView: CAN_VIEW,
  /** To someone in a node its owner opened to everyone, who writes in it. */
  openToAll: 'Everyone can view this node. They read it as it was when its owner last released changes.',
  reading: 'Reading the node…',
  /** `all` counts the node and every node under it. */
  opens: (all: number): string => `Press Share to make ${all <= 1 ? 'this node' : `this node and ${under(all - 1)}`} public.`,
  readAt: (all: number, address: string): string => {
    const short = shortAddress(address)
    return `Anyone can read ${all <= 1 ? 'it' : 'them'} at ${short}${short.endsWith('…') ? '' : '.'}`
  },
  parts: 'Readers see each node as you do: its text, note, tags, task box, icon, properties and the nodes under it.',
  signedBy: (name: string | null, handle: string, domain: string): string => `Signed by this computer as ${identityLine(name, handle, domain)}.`,
  /** The links and values that travel as text, or null with none. */
  mentions: (mentions: { count: number; labels: readonly string[] }): string | null => {
    const { count, labels } = mentions
    if (count === 0) return null
    const lead =
      count === 1
        ? '1 mention points to a node that stays private, so it’ll read as plain text'
        : `${digits(count)} mentions point to nodes that stay private, so they’ll read as plain text`
    return `${lead}: ${inWords(labels, count)}.`
  },
  /** The links to files, which travel as their labels while the files stay on this computer (until the roadmap's stage NF), or null with none. */
  files: (files: { count: number; labels: readonly string[] }): string | null => {
    const { count, labels } = files
    if (count === 0) return null
    const lead =
      count === 1
        ? '1 file stays on this computer, so readers see only its label'
        : `${digits(count)} files stay on this computer, so readers see only their labels`
    return `${lead}: ${inWords(labels, count)}.`
  },
  /** The shared nodes under it, which aren't sent, or null with none. */
  apart: (shared: { count: number; labels: readonly string[] }): string | null => {
    const { count, labels } = shared
    if (count === 0) return null
    const lead =
      count === 1
        ? '1 node under it is shared separately, so readers won’t see it'
        : `${digits(count)} nodes under it are shared separately, so readers won’t see them`
    return `${lead}: ${inWords(labels, count)}.`
  },
  within: (title: string): string =>
    `It’s already public as part of “${cutName(title)}”. Shared by itself, it stays public if “${cutName(title)}” stops being.`,
  inStep: 'Readers have your latest version.',
  /** What Release quietly leaves out, said while the button stands. */
  quietly: 'Release quietly and the people who follow you won’t be told.',
  /** What releasing the changes would do, a count of zero left out. Null with all three at zero. `changed` leaves out the rows that `opened` and `closed` tell of. */
  changes: ({ changed, fresh, gone }: { changed: number; fresh: number; gone: number }): string | null => {
    const said = changesInWords({ changed, fresh, gone }, ['it stops being public', 'they stop being public'])
    return said === '' ? null : `Since your last release, ${said}.`
  },
  /** Why a node is behind with no edit of the person's: a node it mentions is public now, or no longer is. Each null with none. */
  opened: ({ count, labels }: { count: number; labels: readonly string[] }): string | null => {
    if (count === 0) return null
    const names = inWords(labels, count)
    return count === 1
      ? `${names} is public now, so its mention becomes a link when you release.`
      : `${names} are public now, so their mentions become links when you release.`
  },
  closed: ({ count, labels }: { count: number; labels: readonly string[] }): string | null => {
    if (count === 0) return null
    const names = inWords(labels, count)
    return count === 1
      ? `${names} is no longer public, so its link leads nowhere until you release.`
      : `${names} are no longer public, so their links lead nowhere until you release.`
  },
  outOfDate: (domain: string): string => `Can’t reach ${domain}, so this may be out of date.`,
  sending: (done: number, total: number): string => `Releasing ${digits(Math.min(done, total))} of ${nodes(total)}…`,
}

const takesDown = (all: number): string =>
  all <= 1
    ? 'stops being public. Anyone who opens its link is told it’s no longer public. Your notes stay as they are.'
    : 'stop being public. Anyone who opens their links is told they’re no longer public. Your notes stay as they are.'

export const TAKE_DOWN = {
  title: (title: string): string => `Stop sharing “${cutName(title)}” with everyone?`,
  /** `all` counts the node and every node under it. */
  body: (all: number): string => (all <= 1 ? `It ${takesDown(all)}` : `It and ${under(all - 1)} ${takesDown(all)}`),
  /** The same in the Share window, where the choice waits for its button. */
  press: (all: number, button: string): string =>
    all <= 1 ? `Press ${button} and this node ${takesDown(all)}` : `Press ${button} and this node and ${under(all - 1)} ${takesDown(all)}`,
  /** For a node that can't be opened already: what is left to take away. */
  pressDown: (domain: string, button: string): string =>
    `Press ${button} and ${domain} no longer keeps this node. It stays taken down there, so you can’t make it public again until its operator lets it back. Your notes stay as they are.`,
  bodyDown: (domain: string): string =>
    `${domain} took it down, so nobody can open it now. Stop sharing and ${domain} no longer keeps it either. Your notes stay as they are.`,
  /** What another public node keeps public, or null when it keeps nothing. */
  kept: ({ nodes: all, kept, keptBy }: { nodes: number; kept: number; keptBy: string | null }): string | null => {
    if (kept === 0 || keptBy === null) return null
    if (kept >= all) return `It stays public as part of “${keptBy}”, which everyone can view.`
    return `${digits(kept)} of them ${kept === 1 ? 'stays' : 'stay'} public as part of “${keptBy}”.`
  },
}

export const SETTINGS_WORDS = {
  nameTitle: 'Your name',
  nameHelp: 'Shown beside your handle on what you share. It stays on your computers until you first share something, and it’s public from then on.',
  /** About's group of the handle and the instance. */
  group: 'Sharing',
  empty: 'Nothing is public yet. Choose Share… on any node’s menu, then Everyone can view.',
  handle: 'Handle',
  instance: 'Instance',
  list: 'Public nodes',
}

const UNMARKED = 'Still public. Its mark is gone from your notes.'
type Standing = Pick<PublishedEntry, 'state' | 'takenDown' | 'domain'>

/** How a node that the instance's operator took down stands, wherever it is listed. */
function downLine({ state, domain }: Standing): string {
  if (state === 'in-trash') return `In the Trash, and taken down by ${domain}`
  if (state === 'gone') return `No longer in this workspace, and taken down by ${domain}`
  return `Taken down by ${domain}`
}

const STATE: Record<PublishedEntry['state'], string> = {
  'in-step': CAN_VIEW,
  unknown: CAN_VIEW,
  'taken-down': CAN_VIEW,
  changed: 'Everyone can view. Readers don’t have your latest changes yet.',
  'in-trash': 'In the Trash, and still public',
  gone: 'No longer in this workspace, and still public',
  unmarked: UNMARKED,
}

/** The line under a public node's title in Settings, and of one that left the notes in Network. */
export const stateLine = (node: Standing): string => (node.takenDown ? downLine(node) : STATE[node.state])

/** Over a node in Network's By me that everyone can view: how its readers stand. While they are behind, the globe on its row is filled. */
export function byMeLine(node: Standing): string {
  if (node.takenDown) return downLine(node)
  if (node.state === 'in-step') return 'Everyone can view · Readers have your latest version'
  return node.state === 'unmarked' ? UNMARKED : CAN_VIEW
}

export const REMOVE = {
  reading: (computer: string): string => `Looking at what ${computer} released…`,
  published: (computer: string, signed: number, matching: number): string => {
    const lead = `${computer} released ${nodes(signed)}.`
    if (matching === 0) return lead
    if (matching === 1) {
      return `${lead} ${signed === 1 ? 'It' : '1'} matches your notes here, so this computer signs it again and it stays public.`
    }
    return `${lead} ${digits(matching)} match your notes here, so this computer signs them again and they stay public.`
  },
  changed: ({ count, titles }: { count: number; titles: readonly string[] }): string =>
    `${digits(count)} ${count === 1 ? 'has' : 'have'} changed since: ${inWords(
      titles.map((title) => cutName(title)),
      count,
    )}.`,
  releaseMine: 'Release my version',
  takeDown: 'Stop sharing with everyone',
  elsewhere: (count: number): string => `${digits(count)} ${count === 1 ? 'isn’t' : 'aren’t'} in this workspace.`,
  leave: (count: number): string => (count === 1 ? 'Leave it' : 'Leave them'),
  elsewhereHelp: (count: number): string =>
    count === 1
      ? 'Left as it is, it can’t be shown until a computer that holds it releases it again.'
      : 'Left as they are, they can’t be shown until a computer that holds them releases them again.',
  card: 'Your name is signed again too.',
  unreachable: (domains: readonly string[], computer: string): string =>
    `Can’t reach ${inWords(domains)}, so the nodes ${computer} released can’t be signed again now. If you remove it anyway, they can’t be shown until you release their changes.`,
  signing: (count: number): string => `Signing ${nodes(count)} again…`,
}

/** What a refusal is shown with: the answer's own facts, and the handle that was asked for. */
export interface FailureFacts {
  reason: PublishFailure
  domain?: string
  title?: string
  limit?: number
  handle?: string
  /** Said in the set-up, which releases nothing. */
  sharing?: boolean
}

/**
 * Said for a release that stopped after the instance stored part of it. A
 * refusal carries no sign of that, so the dialog chooses this line itself.
 */
export const PARTIAL_LINE = 'The release stopped part-way. The node’s page is as it was. Release it again to finish.'

/** A size in the words of a limit: "1 MB", "512 MB". */
const size = (bytes: number): string => formatBytes(bytes).replace('.0 MB', ' MB')

interface Told extends FailureFacts {
  /** The domain at the start of a sentence, and inside one. */
  Where: string
  where: string
  limits: InstanceLimits | undefined
}

const nothingPublished = ({ sharing }: Told): string => (sharing === true ? '' : ' Nothing was released.')
const unreachable = (told: Told): string => `Can’t reach ${told.where}. Check your connection, then try again.${nothingPublished(told)}`
const notAnInstance = ({ Where }: Told): string => `${Where} didn’t answer as an Aleph instance. Check the address.`
const newer = ({ Where }: Told): string => `${Where} runs a newer version of Aleph’s protocol. Install the newest Aleph, then try again.`
const notNow = (told: Told): string => `${told.Where} can’t take this at the moment. Try again in a while.${nothingPublished(told)}`
const removedHere = (): string => 'This computer was removed from your identity, so it can’t share. Use one of your other computers.'
const later = (): string => 'Another of your computers released a later version. Look at the node, then release your changes again.'
const refused = (told: Told): string => `${told.Where} refused this, and the fault is Aleph’s.${nothingPublished(told)} (${told.reason})`
/** A refusal that opens the set-up again, with no line of its own. */
const none = (): null => null

function overQuota({ where, limits }: Told): string {
  const held =
    limits === undefined
      ? ', counting the ones that are no longer public'
      : `: ${digits(limits.blocks_per_author)} nodes, counting the ones that are no longer public, or ${size(limits.bytes_per_author)}`
  return `This would take you past what ${where} holds for one person${held}. Its operator can raise the limit.`
}

const FAILURES: Record<PublishFailure, (told: Told) => string | null> = {
  off: () => 'Sharing is turned off in this version of Aleph.',
  'no-workspace': () => 'Open a workspace, then try again.',
  'no-identity': () => 'Set up your identity, then try again.',
  locked: () => 'Unlock your key, then try again.',
  'sheet-unconfirmed': () => 'Check your recovery sheet, then share.',
  'removed-here': removedHere,
  removed: removedHere,
  'no-account': none,
  'not-registered': none,
  'not-publishable': () => 'This node can’t be made public.',
  'not-published': () => 'This node isn’t public.',
  busy: () => 'Aleph is still releasing another node. Try again when it’s done.',
  cancelled: () => 'Stopped. Nothing was released.',
  'changed-while-reading': () => 'The node changed while Aleph was reading it. Try again.',
  'bad-address': () => 'That isn’t an address Aleph can use. Type one like example.org.',
  'not-an-instance': notAnInstance,
  'bad-answer': notAnInstance,
  'taken-down': ({ Where, title }) =>
    title === undefined
      ? `${Where} took this node down, so it can’t be released until its operator lets it back.`
      : `${Where} took “${cutName(title)}” down, so a node that holds it can’t be released. Move it out, then try again.`,
  'newer-protocol': newer,
  'unknown-version': newer,
  unreachable,
  'registration-closed': ({ Where }) => `${Where} gives handles only to people its operator has added. Send the operator your key, then try again.`,
  'name-taken': ({ handle, where }) => `${handle === undefined ? 'That handle' : `@${handle}`} is taken on ${where}. Try another handle.`,
  'name-reserved': ({ Where, handle }) => `${Where} keeps ${handle === undefined ? 'that handle' : `@${handle}`} for itself. Try another handle.`,
  'too-many-names': ({ where, limit, limits }) => {
    const most = limit ?? limits?.names_per_author
    if (most === undefined) return `You’ve had as many handles on ${where} as it allows.`
    return `You’ve had ${digits(most)} handles on ${where}, the most it allows.`
  },
  released: ({ where }) => `You left ${where}, so it holds nothing of yours. Set up your handle again to come back.`,
  'over-quota': overQuota,
  'too-large': ({ title, where, limit }) =>
    `${title === undefined ? 'This node' : `“${cutName(title)}”`} is too large for ${where}${limit === undefined ? '' : `, which takes nodes up to ${size(limit)}`}.`,
  'ahead-of-clock': ({ where }) => `This computer’s clock is more than 5 minutes ahead of ${where}’s. Set the clock, then try again.`,
  stale: later,
  conflict: later,
  unavailable: notNow,
  internal: notNow,
  malformed: refused,
  'address-mismatch': refused,
  'wrong-domain': refused,
  'bad-statement': refused,
  'wrong-device': refused,
  'bad-signature': refused,
  'no-grant': refused,
  'bad-grant': refused,
  'wrong-author': refused,
  'method-not-allowed': refused,
  'unsupported-media-type': refused,
  withheld: refused,
  unpublished: refused,
  'not-found': refused,
  // The refusals of an inbox's routes, which no publishing call meets.
  'wrong-person': refused,
  barred: refused,
  'inbox-full': refused,
  replayed: refused,
  expired: refused,
  // The refusals of the operator's routes, which no publishing call meets either.
  'not-operator': refused,
  'wrong-code': refused,
}

/**
 * The line a refused call shows, or null for one that opens the set-up again.
 * `limits` are the instance's own, when the caller has them.
 */
export function failureLine(result: FailureFacts, limits?: InstanceLimits): string | null {
  return FAILURES[result.reason]({ ...result, Where: result.domain ?? 'The instance', where: result.domain ?? 'the instance', limits })
}

/** Remove's line for a refusal. An instance holds only so many removed computers for one person, which `removals_per_person` names. */
export function removeFailureLine(result: FailureFacts, limits?: InstanceLimits): string | null {
  if (result.reason !== 'over-quota') return failureLine(result, limits)
  const most = result.limit ?? limits?.removals_per_person
  const held = most === undefined ? 'as many removed computers for you as it allows' : `${digits(most)} removed computers for you, the most it allows`
  return `${result.domain ?? 'The instance'} already holds ${held}.`
}
