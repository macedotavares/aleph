// The two requests an instance's operator signs (docs/formats/instance-api.md, The operator):
// the claim that makes a person the operator, with the code the instance printed, and an order.
// Both are checked as a request about an inbox is (`signed-request.ts`).

import {
  OPERATOR_CLAIM_PURPOSE,
  OPERATOR_ORDER_PURPOSE,
  operatorClaimRequestProblems,
  operatorOrderRequestProblems,
  type DeviceRemoval,
  type InboxRequestCheck,
  type OperatorClaimRequest,
  type OperatorOrder,
  type OperatorOrderRequest,
  type SignerProof,
} from '@aleph/shared'
import { askedIn, checkRequest, held, type Asked, type RequestKind } from './signed-request.js'
import { signAs } from './statements.js'

const CLAIM: RequestKind = {
  member: 'operator_claim',
  purpose: OPERATOR_CLAIM_PURPOSE,
  problems: operatorClaimRequestProblems,
  maySign: (body) => [body['person']],
}
const ORDER: RequestKind = {
  member: 'operator_order',
  purpose: OPERATOR_ORDER_PURPOSE,
  problems: operatorOrderRequestProblems,
  maySign: (body) => [body['person']],
}

/** A device's claim of the instance at `domain` for its own person, with the code that instance printed. Throws when a reader would refuse it. */
export function signOperatorClaim(input: Asked & { code: string }, deviceSeed: Uint8Array, signer: SignerProof): OperatorClaimRequest {
  const body = { ...askedIn(input), code: input.code }
  const request: OperatorClaimRequest = { operator_claim: body, sig: signAs(OPERATOR_CLAIM_PURPOSE, body, deviceSeed), signer }
  held('signOperatorClaim', checkOperatorClaim(request, { removals: [] }))
  return request
}

/** Whether `value` is a claim of an instance that a device of the person it names signed. The code is the instance's to check. Never throws. */
export function checkOperatorClaim(value: unknown, known: { removals: readonly DeviceRemoval[] }): InboxRequestCheck {
  return checkRequest(value, CLAIM, known.removals)
}

/** A device's order to the instance at `domain`, which its own person runs. Throws when a reader would refuse it. */
export function signOperatorOrder(input: Asked & { order: OperatorOrder }, deviceSeed: Uint8Array, signer: SignerProof): OperatorOrderRequest {
  const body = { ...askedIn(input), order: input.order }
  const request: OperatorOrderRequest = { operator_order: body, sig: signAs(OPERATOR_ORDER_PURPOSE, body, deviceSeed), signer }
  held('signOperatorOrder', checkOperatorOrder(request, { removals: [] }))
  return request
}

/** Whether `value` is an order that a device of the person it names signed. Whether that person is the operator is the instance's to check. Never throws. */
export function checkOperatorOrder(value: unknown, known: { removals: readonly DeviceRemoval[] }): InboxRequestCheck {
  return checkRequest(value, ORDER, known.removals)
}
