// The comparison of a node's bodies with what the instance holds of the
// person (the N4 plan's §4.5 and its table). Each body is built again with both
// times of the receipt at its id, the published and the edited, so the
// fingerprints compare the public parts alone. A body that is sent keeps the
// row's own edited time, and the call stamps it with its own time after.
// Pure: the call reads the list, signs and sends.

import { fingerprintOf } from '@aleph/identity'
import type { PublicKeyHex, PublishedBlock } from '@aleph/shared'
import type { Receipt } from './store.js'

/** What a call sends for a node, and how many of each kind. */
export interface Compared {
  /** Bodies the instance doesn't hold, and bodies it holds in another version: each goes with the call's time, in the node's order. */
  send: PublishedBlock[]
  /** Bodies the instance holds as they are, signed by a removed computer or withheld: each goes again with the receipt's two times, which this computer signs. */
  resign: PublishedBlock[]
  /** Addresses that went public with the node, that it no longer reaches and that no other published node holds: each gets a request to unpublish. */
  gone: string[]
  counts: { fresh: number; changed: number; resign: number; same: number; gone: number }
}

/** `body` as it is built with `published_at` at `stamp`: the time is a member of its own, so the rest of the body is the same. */
export const stampedAt = (body: PublishedBlock, stamp: string): PublishedBlock => ({ ...body, published_at: stamp })

/** `body` as the instance holds it when nothing public in it differs: with both of the receipt's times. */
const heldAs = (body: PublishedBlock, held: Receipt): PublishedBlock => ({ ...stampedAt(body, held.publishedAt), updated_at: held.updatedAt })

/**
 * Section 4.5's table for `bodies`, the node's as the walk read them, against
 * `receipts`, what the instance lists for the person. A body with no receipt is
 * fresh. One whose fingerprint, built with the receipt's times, differs from
 * the receipt's is changed. One that matches goes again only when its signer
 * `removed` holds a removal, or the instance withholds it, and is otherwise
 * left alone. An id of `members` (what went public with this node before) that
 * the walk no longer reaches is gone when the instance still lists it and
 * `heldElsewhere` says no other published node holds it: an address the list
 * leaves out holds nothing already.
 */
export function compare(
  bodies: readonly PublishedBlock[],
  receipts: ReadonlyMap<string, Receipt>,
  members: readonly string[],
  heldElsewhere: (id: string) => boolean,
  removed: (device: PublicKeyHex) => boolean,
): Compared {
  const out: Compared = { send: [], resign: [], gone: [], counts: { fresh: 0, changed: 0, resign: 0, same: 0, gone: 0 } }
  for (const body of bodies) {
    const held = receipts.get(body.id)
    if (held === undefined) {
      out.send.push(body)
      out.counts.fresh += 1
      continue
    }
    const asHeld = heldAs(body, held)
    if (fingerprintOf(asHeld) !== held.fingerprint) {
      out.send.push(body)
      out.counts.changed += 1
    } else if (held.withheld || removed(held.device)) {
      out.resign.push(asHeld)
      out.counts.resign += 1
    } else out.counts.same += 1
  }
  const reached = new Set(bodies.map((body) => body.id))
  out.gone = [...new Set(members)].filter((id) => !reached.has(id) && receipts.has(id) && !heldElsewhere(id))
  out.counts.gone = out.gone.length
  return out
}
