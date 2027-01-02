import { LINK_JOIN_PURPOSE, MEMBER_ACCEPT_PURPOSE, MEMBER_LEAVE_PURPOSE, WRAP_PURPOSE, type ControlPurpose } from '@aleph/shared'
import { isRecord } from './signing-bytes.js'

// What a room's control document is, by its members alone: kept free of Node, because the page of a link that lets
// people edit checks a room's log too (`browser/`).

/** The control documents a member's device signs, by the member that holds each one's body: its purpose, and whether the body names the person it speaks for. */
const DEVICE_SIGNED = [
  { member: 'leave', purpose: MEMBER_LEAVE_PURPOSE, forPerson: true },
  { member: 'accept', purpose: MEMBER_ACCEPT_PURPOSE, forPerson: true },
  { member: 'join', purpose: LINK_JOIN_PURPOSE, forPerson: true },
  { member: 'wrap', purpose: WRAP_PURPOSE, forPerson: false },
] as const

/** The body a device signed in `doc`, with what kind of document it makes it, or null for what the node's key signs. */
export function deviceSigned(doc: Record<string, unknown>): { body: Record<string, unknown>; purpose: ControlPurpose; forPerson: boolean } | null {
  for (const { member, purpose, forPerson } of DEVICE_SIGNED) {
    const body = doc[member]
    if (isRecord(body)) return { body, purpose, forPerson }
  }
  return null
}

/** The room a control document names: its `issuer` for what the node's key signs, its body's `room` for what a device signs. */
export const roomNamed = (doc: Record<string, unknown>): unknown => deviceSigned(doc)?.body.room ?? doc.issuer
