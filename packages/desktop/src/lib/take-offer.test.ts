// A click that takes an empty property's offer, on its mark or on its chip
// (backlog #1784, #2097): it reads the offer again, fills only when one
// click fills it, and writes nothing when the offer changed.

import { describe, expect, it, vi } from 'vitest'
import type { FieldOffer, FieldOfferNode } from '@aleph/shared'
import { takeOffer } from './take-offer.js'

const vera: FieldOfferNode = { id: 'vera', label: 'Vera' }
const otto: FieldOfferNode = { id: 'otto', label: 'Otto' }
const fills: FieldOffer = { propertyId: 'attendees', nodes: [vera, otto], fills: true }
const chooses: FieldOffer = { propertyId: 'organizer', nodes: [vera, otto], fills: false }

/** A fill that records the nodes it was given. */
function filler() {
  const filled: Array<readonly FieldOfferNode[]> = []
  const fill = vi.fn((nodes: readonly FieldOfferNode[]) => {
    filled.push(nodes)
    return Promise.resolve()
  })
  return { filled, fill }
}

describe('a click that takes an offer', () => {
  it('fills the property with every node of an offer that fills, read again first', async () => {
    const { filled, fill } = filler()
    const recheck = vi.fn((shown: FieldOffer) => Promise.resolve(shown))
    await expect(takeOffer(fills, recheck, fill)).resolves.toBe('filled')
    expect(recheck).toHaveBeenCalledWith(fills)
    expect(filled).toEqual([[vera, otto]])
  })

  it('fills a property that takes one node with that node', async () => {
    const { filled, fill } = filler()
    const one: FieldOffer = { propertyId: 'project', nodes: [otto], fills: true }
    await expect(takeOffer(one, (shown) => Promise.resolve(shown), fill)).resolves.toBe('filled')
    expect(filled).toEqual([[otto]])
  })

  it('leaves the choice to a picker when the offer has more than one way to fill it', async () => {
    const { fill } = filler()
    await expect(takeOffer(chooses, (shown) => Promise.resolve(shown), fill)).resolves.toBe('choose')
    expect(fill).not.toHaveBeenCalled()
  })

  it('writes nothing when the offer read again has changed', async () => {
    const { fill } = filler()
    await expect(takeOffer(fills, () => Promise.resolve(null), fill)).resolves.toBe('changed')
    expect(fill).not.toHaveBeenCalled()
  })
})
