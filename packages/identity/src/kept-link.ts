import { LINK_ANSWER_PURPOSE, ROOM_OPEN_PURPOSE, type KeptLinkCheck, type LinkPart, type PublicKeyHex } from '@aleph/shared'
import { isRoomOf } from './node-link.js'
import { isPublicKey, isRecord } from './shapes.js'
import { checkControl } from './shared-node.js'

// What an instance answers for a private link, judged by the Aleph that opens the link (docs/formats/shared-node.md,
// The link). The page that opens one in a browser judges it in the same order, with the browser's own cryptography
// (`browser/open-link.ts`), and one test holds both to the same answers.

/**
 * Whether `given`, an instance's answer, is what the node of the address `at` has for the link `part` is from. The room
 * is the first thing judged, before any document of it is read, because an instance can make up a room of its own.
 */
export function checkKeptLink(part: LinkPart, given: unknown, at: { person: PublicKeyHex; node: string }): KeptLinkCheck {
  if (!isRecord(given) || !isRecord(given.open) || !isRecord(given.answer)) return { ok: false, reason: 'malformed' }
  const { open, answer } = given
  const room = open.issuer
  if (!isPublicKey(room)) return { ok: false, reason: 'malformed' }
  if (!isRoomOf(part, room) || answer.issuer !== room) return { ok: false, reason: 'wrong-room' }
  if (open.purpose !== ROOM_OPEN_PURPOSE || answer.purpose !== LINK_ANSWER_PURPOSE) return { ok: false, reason: 'malformed' }
  for (const doc of [open, answer]) {
    const check = checkControl(doc, room, { removals: [] })
    if (!check.ok) return { ok: false, reason: check.reason === 'bad-signature' ? 'bad-signature' : 'malformed' }
  }
  if (open.subject !== at.person || open.node !== at.node) return { ok: false, reason: 'wrong-address' }
  return { ok: true, kept: given as object as Extract<KeptLinkCheck, { ok: true }>['kept'] }
}
