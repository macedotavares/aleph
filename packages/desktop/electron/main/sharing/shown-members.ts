// The members of a shared node as the Share window lists them: what each may
// do, the name and handle their instance gave, and how they stand in it.

import type { NetworkPerson, SharedNodeDetails } from '@aleph/shared'
import { waitsFor } from './accepted.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'

/** A person's name and handle as their instance gave them, the handle with its domain. The card in the node's document names them first. */
const handleOn = ({ name, handle, domain }: NetworkPerson): { name?: string; handle?: string } => ({
  ...(name === null ? {} : { name }),
  ...(handle === null ? {} : { handle: `@${handle}${domain === null ? '' : `@${domain}`}` }),
})

export function shownMembers(node: LiveNode, people: People): SharedNodeDetails['members'] {
  const roster = node.roster()
  if (roster === null) return [{ person: node.state.owner, role: 'edit' }]
  return roster.members.map(({ person, role }) => ({
    person,
    role,
    ...handleOn(people.of(person)),
    ...(node.state.byLink?.includes(person) === true ? { byLink: true as const } : {}),
    ...(waitsFor(node, person) ? { waiting: true as const } : {}),
  }))
}
