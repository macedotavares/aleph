// Every string of publishing (docs/plans/n4-publish.md, 4.10 and 4.12), passed
// through the UX copy guide (docs/voice-and-words.md): the menu, the set-up,
// the dialogs, the toasts, the mark, Settings and Remove, the refusals, and the
// sentences that hold counts. The components draw them. An instance's domain is
// never written here: it comes from the answer.

import { PUBLISH_MENU, type InstanceLimits, type PublishFailure } from '@aleph/shared'
import { dayName } from './device-line.js'
import { cutName } from './name-words.js'
import { digits } from './status-words.js'
import { formatBytes } from './byte-size.js'

export const MENU = PUBLISH_MENU

export const BUTTONS = {
  continue: 'Continue',
  cancel: 'Cancel',
  back: 'Back',
  close: 'Close',
  done: 'Done',
  tryAgain: 'Try again',
  publish: 'Publish',
  publishChanges: 'Publish changes',
  publishQuietly: 'Publish quietly',
  unpublish: 'Unpublish',
  unpublishAsk: 'Unpublish…',
  stop: 'Stop',
  claim: 'Claim handle',
  claiming: 'Claiming…',
  checking: 'Checking…',
  copyKey: 'Copy key',
  copied: 'Copied',
  copyLink: 'Copy link',
  openInBrowser: 'Open in browser',
  keepPublished: 'Keep published',
  showMore: 'Show 20 more',
  removeAnyway: 'Remove anyway',
}

/** The toasts, one phrase each, so they take no full stop. */
export const TOASTS = {
  published: (title: string): string => `Published “${cutName(title)}”`,
  publishedChanges: (title: string): string => `Published your changes to “${cutName(title)}”`,
  publishedQuietly: (title: string): string => `Quietly published your changes to “${cutName(title)}”`,
  unpublished: (title: string): string => `Unpublished “${cutName(title)}”`,
  stillPublished: (title: string): string => `“${cutName(title)}” is still published`,
}

export const MARK = {
  inStep: 'Published',
  changed: 'Published. Your changes since aren’t public yet.',
}

/** "@ana@instance.test". */
export const handleLine = (handle: string, domain: string): string => `@${handle}@${domain}`
/** How readers see who published: "Ana Lima (@ana@instance.test)", or the handle alone with no name. */
export const identityLine = (name: string | null, handle: string, domain: string): string =>
  name === null || name === '' ? handleLine(handle, domain) : `${name} (${handleLine(handle, domain)})`

export const SETUP = {
  instanceTitle: 'Where do you want to publish?',
  instanceBody: 'An instance is a server that holds what you publish and gives you an address. Type the address of the one you want to use.',
  instanceLabel: 'Instance',
  handleTitle: 'What’s your handle?',
  handleBody: (domain: string): string =>
    `Your handle is your address on ${domain}, and it’s part of every link to what you publish. Use lowercase letters, digits and hyphens, 3 to 32 characters.`,
  handleLabel: 'Handle',
  handlePrefix: '@',
  handleSuffix: (domain: string): string => `@${domain}`,
  handleRule: 'Use lowercase letters, digits and hyphens, 3 to 32 characters, with a letter or digit first and last and no two hyphens in a row.',
  nameLabel: 'Name',
  nameHelp: 'Shown beside your handle, and public from your first publish. You can change it later or leave it empty.',
  alreadyTitle: (handle: string, domain: string): string => `You’re ${handleLine(handle, domain)}`,
  alreadyBody: (domain: string): string => `This identity already has a handle on ${domain}.`,
  closedTitle: (domain: string): string => `${domain} needs to add you first`,
}

/** What the set-up says where a first Share… opened it: the handle is there for people to share by, and nothing is public. */
export const SHARE_SETUP: typeof SETUP = {
  ...SETUP,
  instanceTitle: 'Where do you want your handle?',
  instanceBody: 'People share with you by your handle, and an instance is the server that gives you one. Type the address of the one you want to use.',
  handleBody: (domain) =>
    `Your handle is your address on ${domain}, and it’s what people type to share with you. Use lowercase letters, digits and hyphens, 3 to 32 characters.`,
  nameHelp: 'Shown beside your handle, to anyone who types it. You can change it later or leave it empty.',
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

export const DIALOG = {
  title: (title: string): string => `Publish “${cutName(title)}”?`,
  changesTitle: (title: string): string => `Publish changes to “${cutName(title)}”?`,
  publishedTitle: (title: string): string => `“${cutName(title)}” is published`,
  reading: 'Reading the node…',
  /** `all` counts the node and every node under it. */
  becomesPublic: (all: number): string => (all <= 1 ? 'This node becomes public.' : `This node and ${under(all - 1)} become public.`),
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
    `It’s already public as part of “${cutName(title)}”. Publishing it by itself keeps it public if “${cutName(title)}” is unpublished.`,
  /** What Publish quietly leaves out, said while the button stands. */
  quietly: 'Publish quietly and the people who follow you won’t be told.',
  /** What publishing the changes would do, a count of zero left out. Null with all three at zero. */
  changes: ({ changed, fresh, gone }: { changed: number; fresh: number; gone: number }): string | null => {
    const parts: string[] = []
    // The first count named carries the noun.
    const named = (n: number): string => (parts.length === 0 ? nodes(n) : digits(n))
    if (changed > 0) parts.push(`${named(changed)} changed`)
    if (fresh > 0) parts.push(`${named(fresh)} ${fresh === 1 ? 'is' : 'are'} new`)
    if (gone > 0) {
      parts.push(`${named(gone)} ${gone === 1 ? 'is no longer under it, so it stops' : 'are no longer under it, so they stop'} being public`)
    }
    return parts.length === 0 ? null : `Since you last published, ${inWords(parts)}.`
  },
  /** "Published on Thursday, 24 December.", as the Calendar names a day, with the year outside this one. */
  publishedOn: (at: number, now: number): string => `Published on ${dayName(new Date(at), new Date(now))}.`,
  outOfDate: (domain: string): string => `Can’t reach ${domain}, so this may be out of date.`,
  sending: (done: number, total: number): string => `Publishing ${digits(Math.min(done, total))} of ${nodes(total)}…`,
}

export const UNPUBLISH = {
  title: (title: string): string => `Unpublish “${cutName(title)}”?`,
  /** `all` counts the node and every node under it. */
  body: (all: number): string =>
    all <= 1
      ? 'It stops being public. Anyone who opens its link is told it’s no longer published. Your notes stay as they are.'
      : `It and ${under(all - 1)} stop being public. Anyone who opens their links is told they’re no longer published. Your notes stay as they are.`,
  /** What another published node keeps public, or null when it keeps nothing. */
  kept: ({ nodes: all, kept, keptBy }: { nodes: number; kept: number; keptBy: string | null }): string | null => {
    if (kept === 0 || keptBy === null) return null
    if (kept >= all) return `It stays public as part of “${keptBy}”, which is published. Unpublishing only removes its own mark.`
    return `${digits(kept)} of them ${kept === 1 ? 'stays' : 'stay'} public as part of “${keptBy}”.`
  },
}

export const SETTINGS_WORDS = {
  nameTitle: 'Your name',
  nameHelp: 'Shown beside your handle on what you publish. It stays on your computers until your first publish or share, and it’s public from then on.',
  group: 'Publishing',
  empty: 'Nothing is published yet. Choose Publish… on any node’s menu to start.',
  handle: 'Handle',
  instance: 'Instance',
  list: 'Published nodes',
  /** The line under a published node's title. */
  state: {
    'in-step': 'Public',
    unknown: 'Public',
    changed: 'Changes not published',
    'in-trash': 'In the Trash, and still public',
    gone: 'No longer in this workspace, and still public',
    unmarked: 'Still public. Its mark is gone from your notes.',
  },
}

export const REMOVE = {
  reading: (computer: string): string => `Looking at what ${computer} published…`,
  published: (computer: string, signed: number, matching: number): string => {
    const lead = `${computer} published ${nodes(signed)}.`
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
  publishMine: 'Publish my version',
  unpublish: 'Unpublish',
  elsewhere: (count: number): string => `${digits(count)} ${count === 1 ? 'isn’t' : 'aren’t'} in this workspace.`,
  leave: (count: number): string => (count === 1 ? 'Leave it' : 'Leave them'),
  elsewhereHelp: (count: number): string =>
    count === 1
      ? 'Left as it is, it can’t be shown until a computer that holds it publishes it again.'
      : 'Left as they are, they can’t be shown until a computer that holds them publishes them again.',
  card: 'Your name is signed again too.',
  unreachable: (domains: readonly string[], computer: string): string =>
    `Can’t reach ${inWords(domains)}, so the nodes ${computer} published can’t be signed again now. If you remove it anyway, they can’t be shown until you publish their changes.`,
  signing: (count: number): string => `Signing ${nodes(count)} again…`,
}

/** What a refusal is shown with: the answer's own facts, and the handle that was asked for. */
export interface FailureFacts {
  reason: PublishFailure
  domain?: string
  title?: string
  limit?: number
  handle?: string
  /** Said in the set-up of a first Share…, which publishes nothing. */
  sharing?: boolean
}

/**
 * Said for a publish that stopped after the instance stored part of it. A
 * refusal carries no sign of that, so the dialog chooses this line itself.
 */
export const PARTIAL_LINE = 'Publishing stopped part-way. The node’s page is as it was. Publish your changes again to finish.'

/** A size in the words of a limit: "1 MB", "512 MB". */
const size = (bytes: number): string => formatBytes(bytes).replace('.0 MB', ' MB')

interface Told extends FailureFacts {
  /** The domain at the start of a sentence, and inside one. */
  Where: string
  where: string
  limits: InstanceLimits | undefined
}

const nothingPublished = ({ sharing }: Told): string => (sharing === true ? '' : ' Nothing was published.')
const unreachable = (told: Told): string => `Can’t reach ${told.where}. Check your connection, then try again.${nothingPublished(told)}`
const notAnInstance = ({ Where }: Told): string => `${Where} didn’t answer as an Aleph instance. Check the address.`
const newer = ({ Where }: Told): string => `${Where} runs a newer version of Aleph’s protocol. Install the newest Aleph, then try again.`
const notNow = (told: Told): string => `${told.Where} can’t take this at the moment. Try again in a while.${nothingPublished(told)}`
const removedHere = (): string => 'This computer was removed from your identity, so it can’t publish. Use one of your other computers.'
const later = (): string => 'Another of your computers published a later version. Look at the node, then publish your changes again.'
const refused = (told: Told): string => `${told.Where} refused this, and the fault is Aleph’s.${nothingPublished(told)} (${told.reason})`
/** A refusal that opens the set-up again, with no line of its own. */
const none = (): null => null

function overQuota({ where, limits }: Told): string {
  const held =
    limits === undefined
      ? ', counting the nodes you’ve unpublished'
      : `: ${digits(limits.blocks_per_author)} nodes, counting the ones you’ve unpublished, or ${size(limits.bytes_per_author)}`
  return `This would take you past what ${where} holds for one person${held}. Its operator can raise the limit.`
}

const FAILURES: Record<PublishFailure, (told: Told) => string | null> = {
  off: () => 'Publishing is turned off in this version of Aleph.',
  'no-workspace': () => 'Open a workspace, then try again.',
  'no-identity': () => 'Set up your identity, then try again.',
  locked: () => 'Unlock your key, then try again.',
  'sheet-unconfirmed': () => 'Check your recovery sheet, then publish.',
  'removed-here': removedHere,
  removed: removedHere,
  'no-account': none,
  'not-registered': none,
  'not-publishable': () => 'This node can’t be published.',
  'not-published': () => 'This node isn’t published.',
  busy: () => 'Aleph is still publishing another node. Try again when it’s done.',
  cancelled: () => 'Stopped. Nothing was published.',
  'changed-while-reading': () => 'The node changed while Aleph was reading it. Try again.',
  'bad-address': () => 'That isn’t an address Aleph can use. Type one like example.org.',
  'not-an-instance': notAnInstance,
  'bad-answer': notAnInstance,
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
  released: ({ where }) => `You left ${where}, so it holds nothing of yours. Set up publishing again to come back.`,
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
