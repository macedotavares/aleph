// The names a window shows for a shared node's members
// (docs/plans/shared-node.md, D30, step 9): the roster names a person by their
// key, and their name is on the card they signed, which travels in the node's
// document. A card is shown when its signature holds and it is the member's
// own, and left out otherwise. The relay never sees one.

import { checkSignedProfile } from '@aleph/identity'
import type { PublicKeyHex, SharedNodeDetails, SignedProfile } from '@aleph/shared'

/** What names are read from: a node's document, by its block's id. */
interface Cards {
  peek(node: string): { document: { members(): ReadonlyMap<PublicKeyHex, SignedProfile> } } | null
}

/** The name on each card of `cards`, by the person whose key signed it. */
function namesOf(cards: ReadonlyMap<PublicKeyHex, SignedProfile>): Map<PublicKeyHex, string> {
  const out = new Map<PublicKeyHex, string>()
  for (const [person, card] of cards) {
    const check = checkSignedProfile(card, { removals: [] })
    if (check.ok && check.author === person && card.profile.name !== undefined) out.set(person, card.profile.name)
  }
  return out
}

/** `details` with each member's name from the node's own document. */
export function withNames(service: Cards, details: SharedNodeDetails[]): SharedNodeDetails[] {
  return details.map((node) => {
    const cards = service.peek(node.node)?.document.members()
    if (cards === undefined) return node
    const names = namesOf(cards)
    const named = <T extends { person: PublicKeyHex }>(people: readonly T[]) =>
      people.map((one) => {
        const name = names.get(one.person)
        return name === undefined ? one : { ...one, name }
      })
    return { ...node, members: named(node.members), ...(node.linkLeft === undefined ? {} : { linkLeft: named(node.linkLeft) }) }
  })
}
