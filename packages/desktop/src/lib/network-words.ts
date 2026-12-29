// The words of the Share window and of Network (docs/plans/network.md), in
// one place. They are a prototype's: the copy pass writes the finished ones.

import type {
  LeftState,
  NetworkFailure,
  NetworkPerson,
  NodeAudience,
  NodesApart,
  PrimitiveType,
  PublishPlan,
  SharedNodeDetails,
  RemoteAuthor,
} from '@aleph/shared'
import { PROPERTY_TYPE_LABELS } from './property-type-labels.js'
import { identityLine, inWords } from './published-words.js'

export const PEOPLE = 'People'
export const EVERYONE_ELSE = 'Everyone else'
export const HANDLE_PLACEHOLDER = '@handle, or @handle@instance'
export const HANDLE_LABEL = 'Share with'

export const ROLE_WORDS = { edit: 'Can edit', view: 'Can view' } as const

export const AUDIENCES: ReadonlyArray<{ id: NodeAudience; label: string; means: string }> = [
  { id: 'people', label: 'No one', means: 'Only the people you name can open it.' },
  {
    id: 'link-view',
    label: 'Anyone with the link can view',
    means: 'Whoever has the link can read the version you last released. Changes after it wait until you release them.',
  },
  { id: 'link-edit', label: 'Anyone with the link can edit', means: 'Whoever has the link can read it and write in it, and can pass the link on.' },
  { id: 'everyone', label: 'Everyone can view', means: 'It has a public page, and people who follow you see it.' },
]

/** Who else can open a node, as anyone in it is told. */
export const openTo = (audience: NodeAudience): string =>
  audience === 'people'
    ? 'Only the people here can open it.'
    : audience === 'everyone'
      ? 'It is public: everyone can read what its owner released.'
      : audience === 'link-edit'
        ? 'Anyone with its link can open it and write in it.'
        : 'Anyone with its link can read it.'

/** A person's full handle, `@bob@pub.example`, or null before their instance named one. */
export const fullHandle = ({ handle, domain }: Pick<NetworkPerson, 'handle' | 'domain'>): string | null =>
  handle === null ? null : `@${handle}@${domain ?? ''}`

export const personName = (person: Pick<NetworkPerson, 'name' | 'handle' | 'domain'>): string => person.name ?? fullHandle(person) ?? 'Someone without a name'

export const failureWords = (reason: NetworkFailure): string =>
  ({
    'bad-handle': 'That isn’t a handle. Type it as @name, or @name@instance.',
    nobody: 'Nobody has that handle. Check how it’s spelled.',
    yourself: 'That’s you.',
    unreachable: 'Aleph can’t reach that person’s instance. Try again in a moment.',
    off: 'Sharing is off on this computer.',
    'no-account': 'Claim a handle first, in Settings › Publishing.',
    'not-found': 'This node is no longer here.',
    'not-owner': 'Only its owner can do that.',
    failed: 'That didn’t work. Try again.',
  })[reason]

/** How many nodes someone made public. */
export const publicNodes = (n: number): string => (n === 0 ? 'Nothing public yet' : `${n.toLocaleString('en')} public ${n === 1 ? 'node' : 'nodes'}`)

const nodes = (n: number): string => `${n.toLocaleString('en')} ${n === 1 ? 'node' : 'nodes'}`

/** What readers have of a public node, against what it reads now. */
export function releaseWords(plan: PublishPlan): string {
  if (plan.state === 'new') return `Press Done to make ${plan.nodes === 1 ? 'it' : `its ${nodes(plan.nodes)}`} public.`
  if (plan.state !== 'changed') return 'Readers have your latest version.'
  const parts = [
    plan.fresh > 0 && `${String(plan.fresh)} new`,
    plan.changed > 0 && `${String(plan.changed)} changed`,
    plan.gone > 0 && `${String(plan.gone)} gone`,
  ]
  return `Since readers got it: ${parts.filter((part) => part !== false).join(', ') || 'small changes'}.`
}

/** A release that didn't reach the instance: what that leaves readers with. */
export const NOT_SENT = {
  first: 'Aleph couldn’t reach your instance, so nothing is public yet. Try again in a moment.',
  changes: 'Aleph couldn’t reach your instance, so readers still have the version before. Try again in a moment.',
}

/** What whoever reads by the link has, for the owner: their version, and what changed since. */
export const linkReleaseWords = ({ changed }: NonNullable<SharedNodeDetails['released']>): string =>
  changed === 0 ? 'Readers have your latest version.' : `Since readers got it: ${String(changed)} changed.`

/** Who can open a node beside the people named, in the middle of a line; null for no one. */
const widerWords = (audience: NodeAudience): string | null =>
  audience === 'people' ? null : (AUDIENCES.find((one) => one.id === audience)?.label.toLowerCase() ?? null)

/** Beside someone the owner named who hasn't taken the node, whatever the reason (rule 22). */
export const NOT_YET = '· hasn’t accepted yet'

const stateOf = ({ changed }: NonNullable<SharedNodeDetails['released']>): 'in-step' | 'changed' => (changed === 0 ? 'in-step' : 'changed')

/** Under the title of a node this person shares: who has it. */
export function audienceLine(node: SharedNodeDetails): string {
  const others = node.members.filter((member) => member.person !== node.you)
  const named =
    others.length === 0
      ? null
      : others.length < 3
        ? others.map((member) => `${member.name ?? member.handle ?? 'someone'}${member.waiting === true ? ' (hasn’t accepted yet)' : ''}`).join(' and ')
        : `${String(others.length)} people`
  const readers = node.released === undefined ? null : readersHave(stateOf(node.released))
  return [named, widerWords(node.audience), readers].filter((part) => part !== null).join(' · ')
}

/** Who a link that was just copied opens for (backlog #2186), where the node's sharing doesn't say. */
export const LINK_COPIED = {
  own: 'Link copied. It opens only in your Aleph.',
  members: 'Link copied. It opens for the people who have this node.',
  public: 'Link copied. Anyone with it can view.',
  waits: 'Link copied. It opens once you press Done.',
}

/** The same for a shared node's link, which its owner copies. */
export function linkCopied(node: SharedNodeDetails | undefined): string {
  if (node?.audience === 'link-edit') return 'Link copied. Anyone with it can edit.'
  if (node !== undefined && node.audience !== 'people') return LINK_COPIED.public
  const others = node?.members.filter((member) => member.person !== node.you) ?? []
  const [first] = others
  if (first === undefined) return 'Link copied. Nobody else can open it yet.'
  if (others.length === 1) return `Link copied. It opens for ${first.name ?? first.handle ?? 'the person you shared with'}.`
  return `Link copied. It opens for the ${others.length.toLocaleString('en')} people you shared with.`
}

const AGO = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/** When readers last got something of a public node: "Released 3 hours ago". */
export function releasedAgo(at: number, now: number): string {
  const minutes = Math.round((at - now) / 60_000)
  if (minutes > -1) return 'Released just now'
  if (minutes > -60) return `Released ${AGO.format(minutes, 'minute')}`
  const hours = Math.round(minutes / 60)
  return `Released ${hours > -24 ? AGO.format(hours, 'hour') : AGO.format(Math.round(hours / 24), 'day')}`
}

/** Under a public node's title: whose it is and when they released it. */
export const releasedBy = (author: RemoteAuthor | null, at: number, now: number): string =>
  [author === null ? null : personLine(author), releasedAgo(at, now)].filter((part) => part !== null).join(' · ')

/** The line under the title of a property that another person's node names. */
export const propertyBy = (author: RemoteAuthor | null, type: PrimitiveType): string =>
  [author === null ? null : personLine(author), `Property of type ${PROPERTY_TYPE_LABELS[type]}`].filter((part) => part !== null).join(' · ')

/** An author in one line, with the full handle, which tells two people of one name apart. */
const personLine = ({ name, handle, domain }: RemoteAuthor): string | null => (handle === null ? name : identityLine(name, handle, domain))

const listed = new Intl.ListFormat('en', { type: 'conjunction' })

const KEEPS_A_COPY = 'Whoever put it in their outline or wrote in it keeps a copy that no longer changes.'

export const STOP_WORDS = { title: 'Stop sharing?', body: `Nobody can open it from you any more. ${KEEPS_A_COPY}` } as const

/** Asked when the link stops giving the people who came by it what they have. */
export function keepWords(came: readonly string[], next: NodeAudience): { title: string; body: string; yes: string; no: string } {
  const who = listed.format(came)
  const otherwise = next === 'link-view' ? 'Otherwise they can only read it.' : `Otherwise it’s no longer shared with them. ${KEEPS_A_COPY}`
  return {
    title: `Keep ${who} in it?`,
    body: `${who} came by the link. Keep them, and they stay as people you named. ${otherwise}`,
    yes: came.length === 1 ? 'Keep them' : `Keep all ${String(came.length)}`,
    no: 'Don’t keep',
  }
}

/** Asked when someone is removed while the link would let them back in. */
export const removeWords = (name: string): { title: string; body: string; yes: string; no: string } => ({
  title: `Remove ${name}?`,
  body: 'The link would let them back in. Reset it, and you send a new link to whoever still needs one.',
  yes: 'Remove and reset the link',
  no: 'Only remove',
})

/** What readers have of a public node, after its line in By me. */
function readersHave(state: PublishPlan['state'] | LeftState | undefined): string | null {
  // Changes that wait are said by "Release changes…", on the row and on its page (`ReleaseWords`).
  if (state === undefined || state === 'unknown' || state === 'changed') return null
  if (state === 'in-step') return 'up to date'
  return state === 'new' ? 'not released yet' : 'no longer in your outline'
}

/**
 * The line over a node in By me: whether anyone, by its link or its page, can open it, and whether they have the latest.
 * It names nobody, since the Share window says who has the node (backlog #2162): null for one only named people are in.
 * A node that only has readers is `undefined` here.
 */
export function byMeLine(node: SharedNodeDetails | undefined, state: PublishPlan['state'] | LeftState | undefined): string | null {
  const audience = node?.audience ?? 'everyone'
  const who = widerWords(audience)
  if (who === null) return null
  // Whoever writes in it reads it as it is written: a release is for readers.
  const readers = readersHave(audience === 'everyone' ? state : node?.released === undefined ? undefined : stateOf(node.released))
  return `${who.charAt(0).toUpperCase()}${[who.slice(1), readers].filter((part) => part !== null).join(' · ')}`
}

/** For the owner: the nodes inside that don't go with it. A tag homes a row in the Library, which SN3 is to answer. */
export function staysYours({ count, labels }: NodesApart): string | null {
  if (count === 0) return null
  return `${nodes(count)} inside ${count === 1 ? 'isn’t' : 'aren’t'} shared with them: ${inWords(labels, count)}. Rows with a tag, and nodes that live elsewhere, stay yours for now.`
}

/** For everyone else: that something in the node isn't theirs to see. */
export const somePrivate = ({ count }: NodesApart): string | null => (count === 0 ? null : `${nodes(count)} inside ${count === 1 ? 'is' : 'are'} private`)

/** Putting someone's node, shared or public, in the outline. */
export const FOLLOWING_WORDS = {
  read: 'Mark as read',
  readAll: 'Mark all as read',
  button: (n: number): string => `Following (${n.toLocaleString('en')})`,
  people: 'People you follow',
  someone: 'Follow someone…',
  nobody: 'Follow someone by their handle, and the nodes they make public show here.',
  nothing: 'Nothing public to show.',
  gone: 'No longer public',
}

export const PLACE_WORDS = {
  menu: 'Move to…',
  /** Where a node landed, by the page's name; '' for a page with no words. */
  done: (name: string): string => `Placed in ${name === '' ? 'your outline' : name}`,
}

/** Whose a shared node is, by the name on their card. */
export function ownerName(node: SharedNodeDetails): string {
  const owner = node.members.find((member) => member.person === node.owner)
  return owner?.name ?? owner?.handle ?? 'Someone'
}

/** Who shared a node with this person, what they may do in it and who else can open it (rule 4): "Alice Moreau · Can edit · everyone can view · not in your outline". */
export function sharedBy(node: SharedNodeDetails, now: number): string {
  const standing = node.ended
    ? 'No longer shared'
    : [
        ROLE_WORDS[node.role],
        // Someone reading by the link has a release, not the node as it is written.
        node.released === undefined ? widerWords(node.audience) : releasedAgo(node.released.at, now),
        node.placed ? null : 'not in your outline',
      ]
        .filter((part) => part !== null)
        .join(' · ')
  return `${ownerName(node)} · ${standing}`
}

/** Under the title of a node everyone can view, and nobody writes in with its owner. */
export const SHARED_WITH_EVERYONE = 'Shared: everyone can view'

/** Under the title of a node its owner stopped sharing. Its rows stay in the shared document until SN4 brings them back (docs/plans/network-1-people.md, 1d). */
export const SHARED_WITH_NO_ONE = 'Shared with no one now. It can’t take new rows yet.'

/** Where a passphrase locks this person's key: what waits for it, and the button that asks. */
export const UNLOCK = {
  line: 'Your key is locked, so what you share waits: nothing arrives, and what you write goes out once you unlock it.',
  button: 'Unlock…',
}
