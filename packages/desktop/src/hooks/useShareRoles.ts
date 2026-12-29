// What each person in the Share window may do (docs/plans/network.md, rule 1;
// step 1d; backlog #2212): what the node gives those in it, Can edit for
// someone just named, and whatever the window's owner chose instead. A choice
// changes nothing until the window's one Share (#2182), and one put back to
// what it was is no change.

import { useState } from 'react'
import type { MemberRole, PublicKeyHex, SharedNodeDetails } from '@aleph/shared'

/** Someone and what they may do. */
export interface PersonRole {
  person: PublicKeyHex
  role: MemberRole
}

export interface ShareRoles {
  /** What the window shows for `person`. */
  roleOf: (person: PublicKeyHex) => MemberRole
  choose: (person: PublicKeyHex, role: MemberRole) => void
  /** Drops the choice made for `person`: their line went, or it holds now. */
  forget: (person: PublicKeyHex) => void
  /** The people in the node whom Share gives something other than they have. */
  changed: PersonRole[]
}

export function useShareRoles(node: SharedNodeDetails | null): ShareRoles {
  const [chosen, setChosen] = useState<ReadonlyMap<PublicKeyHex, MemberRole>>(new Map())
  const given = new Map(node?.members.map(({ person, role }) => [person, role]))
  return {
    roleOf: (person) => chosen.get(person) ?? given.get(person) ?? 'edit',
    choose: (person, role) => {
      setChosen((held) => new Map(held).set(person, role))
    },
    forget: (person) => {
      setChosen((held) => new Map([...held].filter(([other]) => other !== person)))
    },
    changed: [...chosen].filter(([person, role]) => given.has(person) && given.get(person) !== role).map(([person, role]) => ({ person, role })),
  }
}
