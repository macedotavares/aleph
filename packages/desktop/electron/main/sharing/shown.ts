// What the windows are told of a shared node (`SharedNodeDetails`): its name, who is in it and what they are called on
// their instances, and who else can open it. Each member's own name is added from their card by `sharing-names.ts`.

import { roleOf } from '@aleph/identity'
import { addressOf, plainInline, type MemberRole, type NodeMember, type PublicKeyHex, type RelayApart, type SharedNodeDetails } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { waitsFor } from './accepted.js'
import { shownLink } from './link-open.js'
import { openInvitations, shownInvitation } from './node-duties.js'
import type { LiveNode } from './node.js'
import { membersNow, type MemberNow } from './owner-word.js'
import type { People } from './people.js'
import { labelsOf } from './projection.js'

/** The node's name as plain text, from its own document: its first line, with what a mention names read as this index names it. */
export function titleOf(db: Database, node: LiveNode): string {
  const [line = ''] = (node.document.rowContent(node.id, labelsOf(db)) ?? '').split('\n')
  return plainInline(line).trim()
}

/** The members of `node` as the windows show them, each asked about once a run (`People.learn`): what they are called on their instance, and whether the owner waits for them. */
function shownMembers(node: LiveNode, members: readonly MemberNow[], people: People): NodeMember[] {
  return members.map(({ person, ...may }) => ({ ...calledOn(person, people), ...may, ...(waitsFor(node, person) ? { waiting: true as const } : {}) }))
}

/** What `person` is called on their instance, asked about once a run. */
function calledOn(person: PublicKeyHex, people: People): Pick<NodeMember, 'person' | 'handle' | 'domain'> {
  people.learn(person)
  const { handle, domain } = people.of(person)
  return { person, ...(handle === null || domain === null ? {} : { handle, domain }) }
}

/**
 * That everyone can view `node`, as its owner said it, with the public page's address: the handle is read from the
 * owner's own claim on that instance, since the log holds none, and the address is null until one is known.
 */
function shownAudience(node: LiveNode, people: People): Pick<SharedNodeDetails, 'everyone'> {
  const domain = node.roster()?.everyone?.domain
  if (domain === undefined) return {}
  const owner = people.of(node.state.owner)
  return { everyone: { address: owner.handle === null || owner.domain !== domain ? null : addressOf(domain, owner.handle, node.id) } }
}

/** Who the windows are told for, and how the node's relay answers. */
interface Seen {
  db: Database
  people: People
  you: PublicKeyHex
  now: number
  line: { online: boolean; apart: RelayApart | null }
}

/** `node` as the windows are told of it, with no member's name. */
export function shownNode(node: LiveNode, { db, people, you, now, line }: Seen): SharedNodeDetails {
  const { state } = node
  const roster = node.roster()
  const role: MemberRole = roster === null || !node.caughtUp ? state.role : (roleOf(roster, you) ?? 'view')
  return {
    node: state.node,
    title: titleOf(db, node),
    relay: state.relay,
    ...line,
    opened: state.opened,
    owner: state.owner,
    role,
    members: shownMembers(node, membersNow(node), people),
    ...shownAudience(node, people),
    ...shownLink(node, (person) => calledOn(person, people)),
    you,
    keyed: node.keys.node !== null,
    invitations: node.keys.node === null ? [] : openInvitations(node, now).map(shownInvitation),
    unsent: node.unsent.count(),
  }
}
