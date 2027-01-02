// The words of Network and of the Share window's people (docs/plans/
// network.md, rules 21, 22 and 25), in one place so the windows and the tests
// read them alike.

import type { InboxAway, MemberRole, NetworkFailure, NetworkPerson, NetworkRequest, RelayApart, SharedEnding, SharedNodeDetails } from '@aleph/shared'
import { cutName, namesInWords } from './name-words.js'
import { EVERYONE } from './published-words.js'
import { NONE_ACCEPTED_YET, NOT_ACCEPTED_YET, apartLine, relayHost, shareFailure } from './sharing-words.js'

const ROLE_WORDS = { edit: 'can edit', view: 'can view' } as const

/** A person's full handle, `@bea@aleph.example`, or null before their instance named one. */
export const fullHandle = ({ handle, domain }: { handle?: string | null | undefined; domain?: string | null | undefined }): string | null =>
  handle == null ? null : `@${handle}@${domain ?? ''}`

/** What a person is called: by their card, else by their handle. */
export const personName = (person: Pick<NetworkPerson, 'name' | 'handle' | 'domain'>): string => person.name ?? fullHandle(person) ?? 'Someone without a name'

export const REQUESTS = 'Requests'
export const WITH_ME = 'With me'
export const BY_ME = 'By me'
export const BLOCKED = 'Blocked'
export const ACCEPT = 'Accept'
export const OPEN = 'Open'
export const DECLINE = 'Decline'
export const BLOCK = 'Block'
export const UNBLOCK = 'Unblock'
export const SHARE_BUTTON = 'Share…'
export const PEOPLE_BUTTON = 'People…'

export const WITH_ME_EMPTY = 'Nodes people share with you show here. If someone sent you a link, paste it in the field above.'
export const BY_ME_EMPTY = 'Nodes you share show here. Right-click a node and choose Share…'

/** The count beside Network, as it is read out. */
export const waitingCount = (count: number): string => (count === 1 ? '1 new node' : `${count.toLocaleString('en')} new nodes`)

/** The title of a node that waits, as its invitation gives it: a longer one was cut, and one with no text has a name all the same. */
export const requestTitle = ({ title, cut }: NetworkRequest): string => (title === '' ? 'Untitled' : cut === true ? `${title}…` : title)

/** After the name of whoever shared a node: "shared it with you. You can edit it." */
export const requestNote = (request: NetworkRequest): string => `shared it with you. You ${ROLE_WORDS[request.role]} it.`

/** Who shares the node, by their name, else by their handle. */
function ownerName(node: SharedNodeDetails): string {
  const owner = node.members.find((member) => member.person === node.owner)
  return owner === undefined ? 'Someone without a name' : memberName(owner)
}

/** A member as a list names them: by their card, else by their handle. */
const memberName = (member: SharedNodeDetails['members'][number]): string => member.name ?? fullHandle(member) ?? 'Someone without a name'

/** Who has a node of this person's: `name` is cut to the room there is, `rest` follows it, and `all` names everyone. */
export interface WhoHas {
  name: string
  rest: string
  all: string
}

/** Said of a node of this person's that holds nobody but them: on its By me line, and in the question before its sharing stops. */
export const NOBODY_ELSE = 'Nobody else is in this node yet'

/**
 * The line over a row in By me: who has the node and what they may do. It names the first who accepted, and says that
 * nobody has yet where that is so, since what someone may do has no effect until then. Null while nobody but its owner is
 * in it.
 */
export function byMeWho(node: SharedNodeDetails): WhoHas | null {
  const others = node.members.filter((member) => member.person !== node.owner)
  const [first] = others
  if (first === undefined) return null
  const accepted = others.find((member) => member.waiting !== true)
  const more = others.length - 1
  const count = more === 0 ? '' : more === 1 ? ' and 1 other' : ` and ${more.toLocaleString('en')} others`
  const access = others.every((member) => member.role === first.role) ? ` · ${ROLE_WORDS[first.role]}` : ''
  const unaccepted = ` ${more === 0 ? NOT_ACCEPTED_YET : NONE_ACCEPTED_YET}`
  return {
    name: memberName(accepted ?? first),
    rest: `${count}${accepted === undefined ? unaccepted : access}`,
    all: others.map((member) => `${memberName(member)} · ${ROLE_WORDS[member.role]}${member.waiting === true ? ` ${NOT_ACCEPTED_YET}` : ''}`).join('\n'),
  }
}

/** Said of a node someone shares with this person that their outline holds nowhere. */
export const NOT_IN_OUTLINE = 'Not in your outline'

/**
 * Over a row in With me: who shares the node, whether everyone can view it, and whether this person's outline holds it
 * nowhere. What they may do in it is the row's to say, by its Can view chip, so the list doesn't say it twice (#2199).
 */
export const withMeLine = (node: SharedNodeDetails, notPlaced = false): string =>
  `${ownerName(node)}${node.everyone === undefined ? '' : ` · ${EVERYONE.canView}`}${notPlaced ? ` · ${NOT_IN_OUTLINE}` : ''}`

/** Under the node's title, which carries no chip: the same, with what this person may do in it. */
export const titleLine = (node: SharedNodeDetails, notPlaced = false): string =>
  `${ownerName(node)} · ${ROLE_WORDS[node.role]}${node.everyone === undefined ? '' : ` · ${EVERYONE.canView}`}${notPlaced ? ` · ${NOT_IN_OUTLINE}` : ''}`

/** On hover over the Can view chip of a node's row. */
export const CAN_VIEW_TIP = 'You can read this node. Its owner can let you edit it.'

/** The toast when the owner took away the right to edit while this person's caret was in the node. */
export const viewOnlyNow = (node: SharedNodeDetails): string => `${ownerName(node)} changed what you can do here. You can view this node now, not edit it.`

/** A node by its name inside a sentence, "this node" for one with none. */
const nodeInWords = (title: string): string => (title === '' ? 'this node' : cutName(title))
/** The same at a sentence's start. */
const nodeFirst = (title: string): string => (title === '' ? 'This node' : cutName(title))

/** The toast when a delete took a node someone shares with this person out of the last place their outline held it. */
export const takenOutWords = (title: string): string => `Took ${nodeInWords(title)} out of your outline. It stays in Network.`

/** The toast when a node is no longer shared with this person, which says so of their copy where they kept one. */
export const endedToast = ({ title, copy }: Pick<SharedEnding, 'title' | 'copy'>): string => {
  const ended = `${nodeFirst(title)} is no longer shared with you.`
  return copy === null ? ended : `${ended} Your copy is now your own node.`
}

export const STOP_SHARING_BUTTON = 'Stop sharing…'
export const LEAVE_BUTTON = 'Leave…'
export const removePerson = (name: string): string => `Remove ${name}`

/** What the question before a node's sharing ends says, and the toast once it has (docs/plans/network.md, rules 18 to 20). */
interface EndingWords {
  title: string
  body: string[]
  confirm: string
  done: string
}

/** What the people who lose the node keep: a copy that is theirs, for those who placed it or wrote in it. */
function whatTheyKeep(names: readonly string[]): string {
  const keep = names.length === 1 ? `${namesInWords(names)} keeps` : `${namesInWords(names)} each keep`
  return `${keep} a copy of their own if they placed it or wrote in it. Later changes stop reaching them.`
}

/** `others` are the people in the node beside its owner, by name. */
export function endingWords(how: 'remove' | 'stop' | 'delete' | 'leave', title: string, others: readonly string[], owner: string): EndingWords {
  const node = nodeInWords(title)
  if (how === 'remove')
    return {
      title: `Remove ${namesInWords(others)} from ${node}?`,
      body: [whatTheyKeep(others)],
      confirm: 'Remove',
      done: `Removed ${namesInWords(others)} from ${node}`,
    }
  if (how === 'leave')
    return {
      title: `Leave ${node}?`,
      body: [
        'If you placed it or wrote in it, you keep a copy of your own, as the node is now.',
        `Undo can’t take you back. ${owner} can share the node with you again.`,
      ],
      confirm: 'Leave',
      done: `Left ${node}`,
    }
  const nobody = `${NOBODY_ELSE}. Its links stop working.`
  if (how === 'stop')
    return {
      title: `Stop sharing ${node}?`,
      body: [others.length === 0 ? nobody : whatTheyKeep(others), 'The node stays in your notes. Undo shares it again.'],
      confirm: 'Stop sharing',
      done: `Stopped sharing ${node}`,
    }
  return {
    title: `Delete ${node}?`,
    body: [
      others.length === 0 ? `Deleting this node stops sharing it. ${nobody}` : `Deleting this node stops sharing it. ${whatTheyKeep(others)}`,
      'The node goes to the Trash. Undo brings it back and shares it again.',
    ],
    confirm: 'Delete and stop sharing',
    done: `Deleted ${node} and stopped sharing it`,
  }
}

/** Why a node's sharing didn't end. */
export function endingFailure(reason: NetworkFailure): string {
  if (reason === 'not-owner') return 'Only the node’s owner can do that.'
  if (reason === 'not-found') return 'This node is no longer shared.'
  return 'That didn’t work. Try again.'
}

/** Network's line while the relay is out of reach. */
export const relayAwayLine = (relay: string): string =>
  `Aleph can’t reach the relay at ${relayHost(relay)}. What’s shared here may be out of date, and what you write goes out once it can.`

/** Network's line while the relay and this Aleph share no version of their messages. */
export const relayApartLine = (relay: string, apart: RelayApart): string => `${apartLine(relay, apart)} What you write goes out after that.`

/** Network's line while the person's inbox can't be read at their own instance, where nodes shared with them wait unseen. */
export const inboxAwayLine = ({ domain, newer }: InboxAway): string =>
  newer
    ? `Your instance at ${domain} needs a newer version of Aleph. Update Aleph on this computer to see the nodes people share with you.`
    : `Aleph can’t reach your instance at ${domain}. Nodes people share with you show here once it can.`

/** Network's line while this computer waits for another to approve it, when nothing shared with the person can arrive here. */
export const APPROVAL_WAITING_LINE =
  'This computer is waiting for approval. Nodes people share with you show here once you approve it in Settings › Identity on a computer that holds your key.'

/** Where a passphrase locks this person's key: what waits for it, and the button that asks. */
export const UNLOCK = {
  line: 'Your key is locked, so what you share waits: nothing arrives, and what you write goes out once you unlock it.',
  /** On a computer that asked to be approved: the lock keeps its request unread, so the line promises no outcome. */
  requestLine: 'Your key is locked, so this computer’s request for approval waits.',
  button: 'Unlock…',
}

export const HANDLE_LABEL = 'Share with'
export const HANDLE_PLACEHOLDER = '@handle'
export const OFFERS_LABEL = 'People you share with'
export const FIRST_TIME = 'First time sharing with them'
/** Beside someone in the Share window's list who gets the node at the press of Share. */
export const NOT_SHARED_YET = '· Not shared yet'
export const dropPerson = (name: string): string => `Don’t share with ${name}`

export const inItAlready = (name: string): string => `${name} is in this node already.`
export const namedAlready = (name: string): string => `${name} is in the list already.`
/** The toast once the window changed what people in the node may do. */
export function rolesChanged(changed: ReadonlyArray<{ name: string; role: MemberRole }>): string {
  const [first] = changed
  return changed.length === 1 && first !== undefined
    ? `${first.name} ${ROLE_WORDS[first.role]} this node now`
    : `Changed what ${changed.length.toLocaleString('en')} people can do in this node`
}
/** The toast once people have the node, and the hover of a shared node's bullet. */
export const sharedWith = (names: readonly string[]): string => `Shared with ${namesInWords(names)}`

/** A node inside another by its name in a list, one with none among them. */
const insideNames = (titles: readonly string[]): string => namesInWords(titles.map((title) => (title === '' ? 'an unnamed node' : title)))

/**
 * The nodes inside a shared one, by title, that the people in it see as "private node". `names` are the people who
 * have none of them; null where they differ in which ones they have.
 */
export function insideLine(titles: readonly string[], names: readonly string[] | null): string {
  const one = titles.length === 1
  const nodes = one ? '1 node inside isn’t' : `${titles.length.toLocaleString('en')} nodes inside aren’t`
  const sees = names === null ? 'Anyone without one of them sees' : 'They see'
  return `${nodes} shared with ${names === null ? 'everyone here' : namesInWords(names)}: ${insideNames(titles)}. ${sees} “private node” in ${one || names === null ? 'its' : 'their'} place.`
}

/** The switch that shares them too: `count` of the `all` the line names are this person's to share. */
export const shareInsideLabel = (count: number, all: number): string =>
  count < all ? 'Share the ones that are yours too' : count === 1 ? 'Share it with them too' : 'Share them too'

/** The switch's words where someone who lacks them has no handle, so "them" would take in a person the press passes over. */
export const shareInsideWithLabel = (titles: readonly string[], names: readonly string[]): string =>
  `Share ${insideNames(titles)} with ${namesInWords(names)} too`

/** Said of the people in the node whom no invitation can reach, having no handle (backlog #2261). */
export const untoldLine = (names: readonly string[], titles: readonly string[]): string =>
  `Aleph can’t tell ${namesInWords(names)} about ${insideNames(titles)}, because they have no handle.`

/** The button under that line, one for each of those nodes: the way such a person gets in. */
export const untoldLinkLabel = (title: string): string => `Copy invitation link to ${insideNames([title])}`

/** The toast once the window shared the nodes inside alone. */
export const insideShared = (titles: readonly string[], names: readonly string[]): string => `Shared ${insideNames(titles)} with ${namesInWords(names)}`

/** An answer to a request, or an unblock, that didn't go through. */
export const answerFailure = (reason: NetworkFailure): string => (reason === 'failed' ? 'That didn’t work. Try again.' : networkFailure(reason))

/** A private link's own refusals, which the Join window says with whose node it is (`link-open-words.ts`). */
const isLinkFailure = (reason: NetworkFailure): reason is Extract<NetworkFailure, `link-${string}`> => reason.startsWith('link-')

/** Why naming someone in a node didn't go through. */
export function networkFailure(reason: NetworkFailure): string {
  if (isLinkFailure(reason)) return 'That didn’t work. Try again.'
  switch (reason) {
    case 'bad-handle':
      return 'That isn’t a handle. One looks like @name.'
    case 'nobody':
      return 'Nobody has that handle. Check how it’s spelled.'
    case 'own-instance-away':
      return 'Aleph can’t reach your instance, so nothing changed. Try again in a moment.'
    case 'no-handle':
      return 'A link’s address holds your handle. Claim one in Settings › Sharing first.'
    case 'yourself':
      return 'That’s your own handle.'
    case 'instance-away':
      return 'Aleph can’t reach their instance to look them up. Try again in a moment.'
    case 'already-member':
      return 'They’re in this node already.'
    case 'not-owner':
      return 'Only the node’s owner can share it.'
    case 'unreachable':
      return 'Aleph can’t reach the relay. Try again in a moment.'
    case 'aleph-older':
      return 'The relay needs a newer version of Aleph. Update Aleph, then try again.'
    case 'relay-older':
      return 'This Aleph needs a newer relay. Whoever runs the relay has to update it first.'
    case 'not-found':
      return 'This node is no longer here.'
    default:
      return shareFailure(reason, 'share') ?? 'That didn’t work. Try again.'
  }
}

/** Whose words an undo or a redo of a step in a shared node left as they were (D45). Past three names, the count of the rest. */
export function laterLeft(step: 'undo' | 'redo', names: readonly string[]): string {
  const named = names.filter((name) => name !== '')
  const unnamed = names.length - named.length
  let whose = possessive(namesInWords([...named, ...Array.from({ length: unnamed }, () => 'another member')]))
  if (named.length === 0) whose = unnamed > 1 ? 'other members’' : 'another member’s'
  return `${step === 'undo' ? 'Undo' : 'Redo'} left ${whose} later changes as they are.`
}

/** "Bea’s", "Bea and Rui’s", "Ana, Rui and 3 more people’s". */
const possessive = (words: string): string => (words.endsWith(' more') ? `${words} people’s` : `${words}’s`)
