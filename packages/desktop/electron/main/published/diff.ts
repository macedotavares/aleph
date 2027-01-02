// The comparison of a node's bodies with what the instance holds of the
// person (the N4 plan's §4.5 and its table). Each body is built again with both
// times of the receipt at its id, the published and the edited, so the
// fingerprints compare the public parts alone. A body that is sent keeps the
// row's own edited time, and the call stamps it with its own time after.
// It reads and writes nothing: the call reads the list, signs and sends. A
// call compares a node of any size in units (`compareInUnits`); the keeper,
// which stops at the first difference, compares a body at a time.

import { fingerprintOf } from '@aleph/identity'
import type { PublicKeyHex, PublishedBlock } from '@aleph/shared'
import type { Receipt } from './store.js'
import { eachInUnits } from './units.js'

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
export const heldAs = (body: PublishedBlock, held: Receipt): PublishedBlock => ({ ...stampedAt(body, held.publishedAt), updated_at: held.updatedAt })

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
  const out = nothingYet()
  for (const body of bodies) sortBody(out, body, receipts, removed)
  return withGone(out, bodies, receipts, members, heldElsewhere)
}

/** `compare` a body at a time in units of `PUBLISH_UNIT_MS` (units.ts), so a node of any size holds the main process one unit at a stretch. */
export async function compareInUnits(
  bodies: readonly PublishedBlock[],
  receipts: ReadonlyMap<string, Receipt>,
  members: readonly string[],
  heldElsewhere: (id: string) => boolean,
  removed: (device: PublicKeyHex) => boolean,
): Promise<Compared> {
  const out = nothingYet()
  await eachInUnits(bodies, (body) => {
    sortBody(out, body, receipts, removed)
  })
  const reached = new Set(bodies.map((body) => body.id))
  await eachInUnits(new Set(members), (id) => {
    if (isGone(id, reached, receipts, heldElsewhere)) out.gone.push(id)
  })
  out.counts.gone = out.gone.length
  return out
}

const nothingYet = (): Compared => ({ send: [], resign: [], gone: [], counts: { fresh: 0, changed: 0, resign: 0, same: 0, gone: 0 } })

/** One body sorted by the table: fresh, changed, to sign again, or the same. */
function sortBody(out: Compared, body: PublishedBlock, receipts: ReadonlyMap<string, Receipt>, removed: (device: PublicKeyHex) => boolean): void {
  const held = receipts.get(body.id)
  if (held === undefined) {
    out.send.push(body)
    out.counts.fresh += 1
    return
  }
  const asHeld = heldAs(body, held)
  if (fingerprintOf(asHeld) !== held.fingerprint) {
    out.send.push(body)
    out.counts.changed += 1
  } else if (held.takenDown === null && (held.withheld || removed(held.device))) {
    out.resign.push(asHeld)
    out.counts.resign += 1
  } else out.counts.same += 1
}

/** The addresses that went public with the node and that `bodies` no longer reach, added to `out`. */
function withGone(
  out: Compared,
  bodies: readonly PublishedBlock[],
  receipts: ReadonlyMap<string, Receipt>,
  members: readonly string[],
  heldElsewhere: (id: string) => boolean,
): Compared {
  const reached = new Set(bodies.map((body) => body.id))
  out.gone = [...new Set(members)].filter((id) => isGone(id, reached, receipts, heldElsewhere))
  out.counts.gone = out.gone.length
  return out
}

/** A member the walk no longer reaches, that the instance still lists and that no other published node holds. */
const isGone = (id: string, reached: ReadonlySet<string>, receipts: ReadonlyMap<string, Receipt>, heldElsewhere: (id: string) => boolean): boolean =>
  !reached.has(id) && receipts.has(id) && !heldElsewhere(id)
