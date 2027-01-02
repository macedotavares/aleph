// What a node's private link opens (docs/formats/instance-api.md, The links): kept here, so that the
// link opens the node while its owner's computer is off. Everything kept is sealed for the link, whose
// secret the instance is never sent, so it can serve it to anyone who asks by the node's address.
//
// The node's key signed what is kept, and a computer of the owner's signs each write. A room's answers
// stand in one line, by their turn and then their number, and the instance keeps where a room stands
// for good: whoever copied an old answer can't put it back after the link closed. An address whose
// link closed and one that never had any answer the same.

import { answerHoldsOver, checkLinkKeep, stampOf } from '@aleph/identity'
import type { LinkAnswer, LinkKeep, LinkKeepAnswer, PublicKeyHex } from '@aleph/shared'
import type { Store } from '../db/store.js'
import { aheadOfClock, bytesOf, storable } from './documents.js'
import { currentOf } from './handles.js'
import { quotaOf } from './quota.js'
import { accept, refuse, type ServiceResult } from './result.js'
import type { InstanceSettings } from './settings.js'
import type { Signers } from './signers.js'
import { takenDown } from './takedowns.js'

/** A shared node's address on the instance: whose it is, and its id. */
export type NodePath = Record<'person', PublicKeyHex> & Record<'node', string>

interface Services {
  store: Store
  signers: Signers
  settings: InstanceSettings
}

type Held = NonNullable<ReturnType<Store['linkOfRoom']>>

/** Whether `answer` stands over the last one its room's link had here. Within a turn only answers for one audience follow one another. */
function standsOver(answer: LinkAnswer, held: Held): boolean {
  if (answer.turn !== held.turn) return answer.turn > held.turn
  return answer.audience === held.audience && answerHoldsOver(answer, held)
}

const standingOf = ({ turn, seq, audience }: Held) => ({ link: { turn, seq, audience } })

/**
 * The sealed bytes `answer` goes with: none for one that opens no release, and otherwise the write's own, or the ones the
 * room's link holds already. False where neither has them.
 */
function bytesFor(store: Store, answer: LinkAnswer, held: Held | undefined, sealed: Uint8Array | null): Uint8Array | null | false {
  if (answer.opens !== 'release') return null
  return sealed ?? (held?.digest === answer.digest ? store.linkReleaseOf(held.room) : null) ?? false
}

/** What a write that passed its checks does, inside one transaction. */
function apply({ store, signers, settings }: Services, doc: LinkKeep, sealed: Uint8Array | null, at: number): ServiceResult<LinkKeepAnswer> {
  const { open, answer, signer } = doc
  const { person, node, room } = doc.keep
  if (currentOf(store, person) === undefined) return refuse('not-registered')
  if (signers.isRemoved(person, signer.device)) return refuse('removed')
  const closes = answer.opens === 'nothing'
  // A link whose node is down can still be closed.
  const down = closes ? null : takenDown(store, person, node)
  if (down !== null) return down
  const held = store.linkOfRoom(room)
  const same = held?.sig === answer.sig
  // The same answer is taken again where what it opens was dropped, by its author's leaving or for another room's link.
  if (same && (closes || held.live === 1)) return accept({ result: 'unchanged' })
  if (held !== undefined && !same && !standsOver(answer, held)) return refuse('stale', standingOf(held))
  const bytes = bytesFor(store, answer, held, sealed)
  if (bytes === false) return refuse('malformed')
  const digest = answer.opens === 'release' ? answer.digest : null
  const overQuota = quotaOf(store, settings.limits, [person])
  const { turn, seq, audience, opens, sig } = answer
  const documents = closes ? { open: null, answer: null } : { open: bytesOf(open), answer: bytesOf(answer) }
  store.putLink({ room, person, node, turn, seq, audience, opens, sig, ...documents, digest, sealed: bytes, receivedAt: stampOf(at) })
  signers.noteDevice(signer, at)
  return overQuota() ? refuse('over-quota') : accept({ result: 'stored' })
}

/**
 * The write `body` of the link at the address in the path. The checks run in this order: the document's own
 * (`checkLinkKeep`), with the removals held for its person; the size of each document beside it (`too-large`); the
 * address (`address-mismatch`) and the instance (`wrong-domain`) it names; the clock (`ahead-of-clock`); and then,
 * inside the transaction, what the instance holds.
 */
function keepLink(services: Services, path: NodePath, body: unknown, at: number): ServiceResult<LinkKeepAnswer> {
  const { store, signers, settings } = services
  const checked = checkLinkKeep(body, { removals: signers.removalsFor(body) })
  if (!checked.ok) return refuse(checked.reason)
  const doc = body as LinkKeep
  for (const part of [doc.open, doc.answer]) {
    const kept = storable(part, settings.limits.block_bytes)
    if (!kept.ok) return kept
  }
  if (doc.keep.person !== path.person || doc.keep.node !== path.node) return refuse('address-mismatch')
  if (doc.keep.domain !== settings.domain) return refuse('wrong-domain')
  if (aheadOfClock(doc.answer.issued_at, at)) return refuse('ahead-of-clock')
  return store.transaction(() => apply(services, doc, checked.sealed, at))
}

/** The body of `KeptLinkAnswer`, made by joining the stored documents, so that each is served as the bytes it was verified as. */
const linkBytes = (open: Uint8Array, answer: Uint8Array): Uint8Array =>
  Buffer.concat([Buffer.from('{"open":'), open, Buffer.from(',"answer":'), answer, Buffer.from('}')])

export function makeNodeLinks(store: Store, signers: Signers, settings: InstanceSettings) {
  const services: Services = { store, signers, settings }
  return {
    /** What the link of a person's node opens. */
    read({ person, node }: NodePath): ServiceResult<Uint8Array> {
      const down = takenDown(store, person, node)
      if (down !== null) return down
      const held = store.linkAt(person, node)
      return held === undefined ? refuse('not-found') : accept(linkBytes(held.open, held.answer))
    },
    /** The sealed bytes of the release it opens. */
    readRelease({ person, node }: NodePath): ServiceResult<{ sealed: string }> {
      const down = takenDown(store, person, node)
      if (down !== null) return down
      const sealed = store.linkReleaseAt(person, node)
      return sealed === undefined ? refuse('not-found') : accept({ sealed: Buffer.from(sealed).toString('base64') })
    },
    keep: (path: NodePath, body: unknown, at: number) => keepLink(services, path, body, at),
  }
}
