// The shape of the two requests an instance's operator signs (`types/operator.ts`;
// docs/formats/instance-api.md, The operator), checked with no key. Each function answers a
// sentence for every rule a value breaks, naming the field, and an empty list when it is well
// formed. Whose the signature is stays `@aleph/identity`'s to check.

import { askedProblems } from './inbox-request-format.js'
import { HANDLE_NAME } from './instance-format.js'
import { HEX_64, isObj, matches, signedDocumentProblems, type Obj } from './signed-shape.js'
import type { Admission, KeyList, OperatorOrder, RuleName } from './types/operator.js'

/** The code an instance prints for whoever runs it. */
export const OPERATOR_CODE = /^[0-9a-f]{32}$/

const ADMISSIONS: readonly Admission[] = ['listed', 'open']
/** Each rule, and whether it holds an admission or a whole number from 1. */
export const INSTANCE_RULES: Record<RuleName, 'admission' | 'count'> = {
  handles: 'admission',
  rooms: 'admission',
  blocks_per_author: 'count',
  bytes_per_author: 'count',
  rooms_per_person: 'count',
}
export const KEY_LISTS: readonly KeyList[] = ['handles', 'rooms', 'barred']

const isOneOf = (known: readonly string[], value: unknown): boolean => typeof value === 'string' && known.includes(value)

function setProblems(order: Obj, out: string[]): void {
  const { rule, value } = order
  if (!isOneOf(Object.keys(INSTANCE_RULES), rule)) out.push('order.rule is not one of the rules')
  else if (INSTANCE_RULES[rule as RuleName] === 'admission') {
    if (!isOneOf(ADMISSIONS, value)) out.push('order.value is not listed or open')
  } else if (!Number.isSafeInteger(value) || (value as number) < 1) out.push('order.value is not a whole number from 1')
}

function listingProblems(order: Obj, out: string[]): void {
  if (!isOneOf(KEY_LISTS, order['list'])) out.push('order.list is not one of the lists')
  if (!matches(order['subject'], HEX_64)) out.push('order.subject is not 64 lowercase hex characters')
}

/** What is wrong with an order, by what it does. An order this version doesn't know is refused, never skipped. */
const ORDERS: Record<OperatorOrder['do'], (order: Obj, out: string[]) => void> = {
  read: () => undefined,
  set: setProblems,
  list: listingProblems,
  unlist: listingProblems,
  'free-name': (order, out) => {
    if (!matches(order['name'], HANDLE_NAME)) out.push('order.name is not a handle')
  },
}

/** What is wrong with `order` as an order; empty when it is one. */
export function operatorOrderProblems(order: unknown): string[] {
  if (!isObj(order)) return ['order is not an object']
  const out: string[] = []
  if (!isOneOf(Object.keys(ORDERS), order['do'])) return ['order.do is not one of the orders']
  ORDERS[order['do'] as OperatorOrder['do']](order, out)
  return out
}

/** What is wrong with `value` as a signed claim of an instance; empty when its shape is one. No signature is checked. */
export function operatorClaimRequestProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'operator_claim', what: 'signed claim of an instance', grant: false }, (body, out) => {
    askedProblems(body, 'operator_claim', out)
    if (!matches(body['code'], OPERATOR_CODE)) out.push('operator_claim.code is not 32 lowercase hex characters')
  })
}

/** What is wrong with `value` as a signed order to an instance; empty when its shape is one. No signature is checked. */
export function operatorOrderRequestProblems(value: unknown): string[] {
  return signedDocumentProblems(value, { member: 'operator_order', what: 'signed order to an instance', grant: false }, (body, out) => {
    askedProblems(body, 'operator_order', out)
    out.push(...operatorOrderProblems(body['order']).map((problem) => `operator_order.${problem}`))
  })
}
