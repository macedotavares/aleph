// The copy of a room's node that a page reads through a link that lets people edit (docs/formats/shared-node.md, The
// reading copy): who may leave one, and what the relay hands to whoever has the link. The relay can't read the copy. A
// room holds one, in place of the one before, and drops it with an audience or an epoch (`rooms.ts`).

import { checkLinkRead, checkReading } from '@aleph/identity'
import { stampOf, type LinkReadAnswer, type PublicKeyHex, type RelayClientMessage, type RoomControl } from '@aleph/shared'
import {
  bytesOf,
  controlsAfter,
  recordCode,
  recordOut,
  refuse,
  removalsFor,
  roomFor,
  roomOf,
  rosterNow,
  signerPerson,
  type Caller,
  type RoomContext,
  type Ruled,
} from './rooms.js'

/** Keeps the copy `put` holds: signed by the caller's own device, by someone who may edit, under the room's key, while whoever has the link may edit, and in the room's bytes. */
export function putReading(ctx: RoomContext, caller: Caller, put: Extract<RelayClientMessage, { type: 'put-reading' }>): Ruled<{ n: number }> {
  const found = roomOf(ctx, put.room)
  if (!found.ok) return found
  if (put.envelope.signer.device !== caller.device) return refuse('not-allowed', 'A device puts only the copies it signed.')
  const { row } = found
  const sealed = new Uint8Array(Buffer.from(put.bytes, 'base64'))
  const { limits } = ctx.config
  if (sealed.length > limits.checkpoint) return refuse('record-too-large', `A reading copy holds at most ${limits.checkpoint} bytes here.`)
  const roster = rosterNow(ctx, row)
  if (roster?.audience?.audience !== 'link-edit') return refuse('not-allowed', 'No link opens this node for editing now.')
  const check = checkReading(put.envelope, sealed, { removals: removalsFor(ctx, [caller.person]), roster })
  if (!check.ok) return refuse(recordCode(check.reason), `The copy's check refused it (${check.reason}).`)
  const envelope = bytesOf(put.envelope)
  const { store } = ctx
  const most = roomFor(caller, row.owner, limits)
  const grows = envelope.length + sealed.length - store.readingBytes(row.room)
  if (row.bytes + grows > most) return refuse('room-full', `A room holds at most ${most} bytes here.`)
  store.transaction(() => {
    store.putReading(row.room, { envelope, sealed }, stampOf(ctx.clock()))
  })
  // A copy has no place in a log, so its `ack` numbers nothing.
  return { ok: true, n: 0 }
}

/** The link that lets whoever has it edit the node of `room` now, null for none, and for a room that isn't here. */
function editLinkOf(ctx: RoomContext, room: PublicKeyHex): PublicKeyHex | null {
  const row = ctx.store.room(room)
  const audience = row === undefined ? undefined : rosterNow(ctx, row)?.audience
  return audience?.audience === 'link-edit' ? (audience.link?.public ?? null) : null
}

/** What `value`, a page's request, is answered with, or why it isn't (`checkLinkRead`). */
export function readingFor(
  ctx: RoomContext,
  relay: string,
  value: unknown,
): LinkReadAnswer | Exclude<ReturnType<typeof checkLinkRead>, { ok: true }>['reason'] {
  const check = checkLinkRead(value, { relay, now: ctx.clock(), linkOf: (room) => editLinkOf(ctx, room) })
  if (!check.ok) return check.reason
  const held = ctx.store.reading(check.room)
  const controls = controlsAfter(ctx, check.room, 0)
    .map(({ control }) => control as RoomControl)
    .filter((control) => !('wrap' in control))
  // The copy may be a member's whom no document of their own names, so each member's removals go with the signers'.
  const row = ctx.store.room(check.room)
  const members = row === undefined ? [] : (rosterNow(ctx, row)?.members ?? [])
  const removals = removalsFor(ctx, [...controls.map(signerPerson), ...members.map(({ person }) => person)])
  return { controls, removals, reading: held === undefined ? null : recordOut(held) }
}
