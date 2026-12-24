// What a computer that holds the person's key does for the others
// (docs/plans/n1-identity.md, section 4.4, D15, D16 and D8): it approves a new
// computer when the person types the four words that computer shows, and it
// removes a computer for good.
//
// A request is believed only once it verifies (`documents.ts`): signed by the
// device it names and alive. The typed words are believed only once the
// request's proof holds under their code key. Each wrong answer costs one of
// five tries, after which the request is dead and the new computer asks again
// with new words. The tries are counted in memory: a restart gives five more,
// which the 47 ms of each guess and the 44 bits of four words make worthless
// to an attacker.

import { APPROVAL_TRIES, APPROVAL_WORD_COUNT, type DeviceRecord, type DeviceRequest, type IdentityResult, type PublicKeyHex } from '@aleph/shared'
import { codeKey, makeDeviceStatement, makeRemoval, proofHolds, sealOf, Secret } from '@aleph/identity'
import { isRefusal, isRemoved, readLocal, refuse, withSealed, type Context, type Local, type Refusal } from './context.js'
import { writeKnown } from './store.js'

type Identity = Extract<Local, { kind: 'identity' }>

/** The key under which tries are counted: a request is its device and its time, so a new request starts with five. */
const triesKey = (request: DeviceRequest): string => `${request.device} ${request.requested_at}`

/** Tries left for `request`. */
export const triesLeft = (ctx: Context, request: DeviceRequest): number => ctx.memory.tries.get(triesKey(request)) ?? APPROVAL_TRIES

/** This computer's identity when it stands, holds the key, and its store is open, else the refusal. */
function holding(ctx: Context): Identity | Refusal {
  const local = readLocal(ctx.dir)
  if (local.kind !== 'identity' || isRemoved(local.known, local.state.device) || !local.holdsKey) return refuse('not-holder')
  return ctx.store.locked() ? refuse('locked') : local
}

/** Signs the statement of `device` and writes its record, sealed under the code key `key`, to `known.json` and the folder, and its approval beside it. */
async function approveWith(ctx: Context, local: Identity, request: DeviceRequest, key: Secret): Promise<IdentityResult> {
  const signed = await withSealed(ctx, 'person', (seed) => makeDeviceStatement(seed, request.device, ctx.clock()))
  if (!signed.ok) return signed
  const statement = signed.value
  const record: DeviceRecord = { v: 1, statement, name: request.name, platform: request.platform, seal: key.use((code) => sealOf(statement, code)) }
  writeKnown(ctx.dir, { ...local.known, devices: [...local.known.devices, record] })
  const carrier = ctx.carrier()
  carrier?.writeRecord(record)
  // The new computer can't name the record's path under the person: it reads this copy by its own key.
  carrier?.writeApproval(record)
  ctx.memory.tries.delete(triesKey(request))
  return { ok: true }
}

/**
 * Approves the computer `device` when `words` are the four words it shows.
 * Needs the key here, an open store and a confirmed sheet (D15), and a
 * request in the folder that verifies, is alive and has tries left.
 */
export async function approve(ctx: Context, device: PublicKeyHex, words: readonly string[]): Promise<IdentityResult> {
  const local = holding(ctx)
  if (isRefusal(local)) return local
  if (!local.state.sheetConfirmed) return refuse('sheet-unconfirmed')
  if (words.length !== APPROVAL_WORD_COUNT) return refuse('word-count')
  const carrier = ctx.carrier()
  if (carrier === null) return refuse('no-workspace')
  if (local.known.devices.some((record) => record.statement.subject === device)) return refuse('exists')
  const found = isRemoved(local.known, device) ? null : carrier.request(device, ctx.clock())
  if (found === null) return refuse('unknown-device')
  const left = triesLeft(ctx, found.request)
  if (!found.alive || left <= 0) return refuse('expired')
  const key = new Secret(
    await codeKey(
      words.map((word) => word.trim()),
      device,
    ),
  )
  try {
    if (key.use((code) => proofHolds(found.request, code))) return await approveWith(ctx, local, found.request, key)
    ctx.memory.tries.set(triesKey(found.request), left - 1)
    return refuse('wrong-words', { triesLeft: left - 1 })
  } finally {
    key.wipe()
  }
}

/**
 * Removes the computer `device` for good: the person's key signs a removal,
 * written to `known.json` and the folder. The computer in use can't remove
 * itself, so no one strands themselves by accident.
 */
export async function remove(ctx: Context, device: PublicKeyHex): Promise<IdentityResult> {
  const local = holding(ctx)
  if (isRefusal(local)) return local
  const known = local.known.devices.some((record) => record.statement.subject === device)
  if (!known || device === local.state.device) return refuse('unknown-device')
  if (isRemoved(local.known, device)) return { ok: true }
  const made = await withSealed(ctx, 'person', (seed) => makeRemoval(seed, device, ctx.clock()))
  if (!made.ok) return made
  writeKnown(ctx.dir, { ...local.known, removals: [...local.known.removals, made.value] })
  ctx.carrier()?.writeRemoval(made.value)
  return { ok: true }
}
