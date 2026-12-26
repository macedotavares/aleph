// A click that takes an empty property's offer (backlog #1784, #2097,
// docs/plans/fill-from-links.md): a click on its mark, or on its chip
// while the offer fills. The click reads the offer again first, because a
// source can change in ways the window doesn't see. It fills the property
// when the offer, read again, is still the one shown and one click fills
// it. A changed offer writes nothing, and the mark takes the new answer.

import type { FieldOffer, FieldOfferNode } from '@aleph/shared'

/** What the click did: it filled the property, it wrote nothing because the offer had changed, or it leaves the choice to a picker. */
type OfferTaken = 'filled' | 'changed' | 'choose'

/** Takes `shown`: reads it again with `recheck`, then fills the property with `fill` when one click fills it. */
export async function takeOffer(
  shown: FieldOffer,
  recheck: (shown: FieldOffer) => Promise<FieldOffer | null>,
  fill: (nodes: readonly FieldOfferNode[]) => Promise<void>,
): Promise<OfferTaken> {
  const fresh = await recheck(shown)
  if (fresh === null) return 'changed'
  if (!fresh.fills) return 'choose'
  await fill(fresh.nodes)
  return 'filled'
}
