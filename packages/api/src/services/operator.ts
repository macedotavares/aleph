// The instance's operator (docs/plans/operator.md; docs/formats/instance-api.md, The operator).
// One person is the operator, by their key. They become it with a code that only whoever runs
// the server can read, and a later code replaces them, so that a lost key locks nobody out.
// Their orders come signed through the API, or as words typed on the server
// (`operator-orders.ts`), and both end in `apply`. Each changes one thing, in the transaction
// that notes its request.

import { createHash, randomBytes } from 'node:crypto'
import { checkOperatorClaim, checkOperatorOrder, stampOf } from '@aleph/identity'
import {
  KEY_LISTS,
  type KeyList,
  type ListedKey,
  type OperatorAnswer,
  type OperatorClaimRequest,
  type OperatorOrder,
  type OperatorOrderRequest,
  type PublicKeyHex,
} from '@aleph/shared'
import type { Store } from '../db/store.js'
import { currentOf } from './handles.js'
import { once } from './requests.js'
import { accept, refuse, type ServiceResult } from './result.js'
import { rulesIn } from './rules.js'
import type { Signers } from './signers.js'

const digestOfCode = (code: string): string => createHash('sha256').update(code).digest('hex')

interface Services {
  store: Store
  signers: Signers
  domain: string
}

/** The keys on one list, each with the handle it holds here. */
const keysOn = (store: Store, list: KeyList): ListedKey[] =>
  store.keysListed(list).map(({ key, addedAt }) => {
    const name = currentOf(store, key)?.name
    return { subject: key, added_at: addedAt, ...(name === undefined ? {} : { name }) }
  })

/** What a claim and every order answer: the instance's rules and lists as they now stand. */
const stateOf = (store: Store): OperatorAnswer => ({
  rules: rulesIn(store),
  lists: Object.fromEntries(KEY_LISTS.map((list) => [list, keysOn(store, list)])) as Record<KeyList, ListedKey[]>,
})

/** Puts a key on a list. One that is barred loses the invitations it left here. */
function listKey(store: Store, list: KeyList, key: PublicKeyHex, at: number): void {
  store.listKey(list, key, stampOf(at))
  if (list === 'barred') store.deleteInvitationsFrom(key)
}

/**
 * Lets go of a handle, so that someone else may take it. `conflict` for a holder with published
 * nodes or a private link that opens one, which would lose their address. A claim is public, so anyone could send the old
 * one again: nothing its holder signed until now is let back in, and a claim can be dated up to
 * five minutes ahead, which the later of the two times covers.
 */
function freeName(store: Store, name: string, at: number): ServiceResult<null> {
  const row = store.nameRow(name)
  if (row === undefined) return refuse('not-found')
  const { author } = row
  if (store.listPublished(author, undefined, 1, undefined).length > 0 || store.hasLink(author)) return refuse('conflict')
  if (row.state === 'current') {
    const now = stampOf(at)
    store.barBefore(author, row.claimedAt > now ? row.claimedAt : now)
    // Someone with no name here has no inbox and no card, as when they leave.
    store.deleteProfile(author)
    store.deleteInboxOf(author)
  }
  store.deleteName(name)
  store.countHeld(author)
  return accept(null)
}

/** Does `order`, inside its caller's transaction. */
function apply(store: Store, order: OperatorOrder, at: number): ServiceResult<null> {
  if (order.do === 'free-name') return freeName(store, order.name, at)
  if (order.do === 'set') store.setRule(order.rule, String(order.value))
  if (order.do === 'list') listKey(store, order.list, order.subject, at)
  if (order.do === 'unlist') store.unlistKey(order.list, order.subject)
  return accept(null)
}

/**
 * Makes the person of the claim `body` the operator, in the place of whoever was, when it holds
 * the code the instance printed last. The code is used up, and the person may take a handle.
 */
function claimInstance({ store, signers, domain }: Services, body: unknown, at: number): ServiceResult<OperatorAnswer> {
  const checked = checkOperatorClaim(body, { removals: signers.removalsFor(body) })
  if (!checked.ok) return refuse(checked.reason)
  const { operator_claim: claim, signer } = body as OperatorClaimRequest
  const refusal = () => (store.operatorCode() === digestOfCode(claim.code) ? null : 'wrong-code')
  return once({ store, domain, checked, asked: claim, at, refusal }, () => {
    store.setOperator(checked.person, stampOf(at))
    store.dropOperatorCode()
    store.listKey('handles', checked.person, stampOf(at))
    // So that the instance knows the person, and takes a removal of this computer later.
    signers.noteDevice(signer, at)
    return accept(stateOf(store))
  })
}

/** Does the order in the request `body`, which a device of the operator signed. */
function takeOrder({ store, signers, domain }: Services, body: unknown, at: number): ServiceResult<OperatorAnswer> {
  const checked = checkOperatorOrder(body, { removals: signers.removalsFor(body) })
  if (!checked.ok) return refuse(checked.reason)
  const { operator_order: asked } = body as OperatorOrderRequest
  const refusal = () => (store.operator() === checked.person ? null : 'not-operator')
  return once({ store, domain, checked, asked, at, refusal }, () => {
    const done = apply(store, asked.order, at)
    return done.ok ? accept(stateOf(store)) : done
  })
}

/** `at` is the clock's time in milliseconds. */
export function makeOperator(store: Store, signers: Signers, domain: string) {
  const services: Services = { store, signers, domain }
  return {
    claim: (body: unknown, at: number) => claimInstance(services, body, at),
    order: (body: unknown, at: number) => takeOrder(services, body, at),
  }
}

/** An order typed on the server, whose reach is already the operator's. */
export const applyHere = (store: Store, order: OperatorOrder, at: number): ServiceResult<OperatorAnswer> =>
  store.transaction(() => {
    const done = apply(store, order, at)
    return done.ok ? accept(stateOf(store)) : done
  })

/** A new code to claim the instance with, in the place of the one before. Only its SHA-256 is kept. */
export function newOperatorCode(store: Store, at: number): string {
  const code = randomBytes(16).toString('hex')
  store.setOperatorCode(digestOfCode(code), stampOf(at))
  return code
}
