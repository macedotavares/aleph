// Asking, on a new computer (docs/plans/n1-identity.md, section 4.4 and D16).
// The computer makes a device key and four random words, seals the words in
// `request.sealed` and writes the request into the workspace's folder. At each
// tick it looks for a record of its key under every person folder, and takes
// one only when its statement verifies and names its key, and its seal holds
// under the code key of its words: the seal is what shows that the approver
// typed them, so a record planted by anyone else is never taken.
//
// The words never reach the folder. They rest sealed in app data, and are
// opened for one operation each: to make the code key once, and to show them
// on the page. The code key is kept in memory while the request waits.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  APPROVAL_WORD_COUNT,
  CLOCK_SKEW_MS,
  REQUEST_LIFE_MS,
  type DeviceRecord,
  type IdentityResult,
  type OutgoingRequest,
  type PublicKeyHex,
} from '@aleph/shared'
import { codeKey, isPublicKey, makeRequest, newSeed, publicKeyOf, randomWords, sealHolds, Secret, stampOf, timeOf } from '@aleph/identity'
import { dropPending, isRefusal, isRemoved, localNow, readLocal, refuse, storeForNew, withSealed, type Context, type Pending } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { removeSealed, removeState, writeKeystore, writeKnown, writeSealed, writeState } from './store.js'

/** What `request.sealed` holds: the words, when the request was made, and the device that made it. */
interface Asked {
  words: string[]
  at: number
  device: PublicKeyHex
}

const isWordList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length === APPROVAL_WORD_COUNT && value.every((word) => typeof word === 'string')

function askedOf(bytes: Uint8Array): Asked | null {
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    // why: a damaged file reads as no request, and the parser's message, which quotes it, is dropped.
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const { words, at, device } = value as Record<string, unknown>
  return isWordList(words) && typeof at === 'number' && isPublicKey(device) ? { words, at, device } : null
}

/** The request this computer waits on, opened for one operation, or null when there is none or it won't open now. */
async function openAsked(ctx: Context): Promise<Asked | null> {
  if (!existsSync(join(ctx.dir, 'request.sealed'))) return null
  const opened = await withSealed(ctx, 'request', askedOf)
  return opened.ok ? opened.value : null
}

/** What the page shows of this computer's request, or null with none (or with the store locked). */
export async function outgoingOf(ctx: Context): Promise<OutgoingRequest | null> {
  const asked = await openAsked(ctx)
  if (asked === null) return null
  const ends = asked.at + REQUEST_LIFE_MS
  return { words: asked.words, expiresAt: stampOf(ends), expired: ctx.clock() > ends }
}

/** Deletes this computer's request: its file in the folder, its sealed words, and its code key. */
export async function forgetRequest(ctx: Context): Promise<void> {
  const device = ctx.memory.pending?.device ?? (await openAsked(ctx))?.device
  if (device !== undefined) ctx.carrier()?.deleteRequest(device)
  removeSealed(ctx.dir, 'request')
  dropPending(ctx.memory)
}

async function sealAll(ctx: Context, sealed: Array<['device' | 'request', Uint8Array]>): Promise<IdentityResult | null> {
  for (const [name, bytes] of sealed) {
    const written = await writeSealed(ctx.dir, name, ctx.store, bytes)
    if (!written.ok) return refuse(written.reason)
  }
  return null
}

/** Makes and writes the request of a new device key, and keeps its code key in memory. */
async function makeAsk(ctx: Context, carrier: FolderCarrier, device: Secret): Promise<IdentityResult> {
  const words = randomWords(APPROVAL_WORD_COUNT)
  const at = ctx.clock()
  const pub = device.use(publicKeyOf)
  const key = new Secret(await codeKey(words, pub))
  const request = key.use((code) => device.use((seed) => makeRequest(seed, code, { name: ctx.deviceName, platform: ctx.platform }, at)))
  const asked = new TextEncoder().encode(JSON.stringify({ words, at, device: pub } satisfies Asked))
  try {
    const record = ctx.store.record()
    if (record === null) return refuse('locked')
    writeKeystore(ctx.dir, record)
    const refused = await device.use((seed) =>
      sealAll(ctx, [
        ['device', seed],
        ['request', asked],
      ]),
    )
    if (refused !== null) return refused
    ctx.memory.deviceOpens = true
  } finally {
    asked.fill(0)
  }
  if (carrier.writeRequest(request) === 'failed') {
    key.wipe()
    return refuse('no-workspace')
  }
  ctx.memory.pending = { device: pub, at, key }
  return { ok: true }
}

/**
 * Asks for approval of this computer. It needs an open workspace, and no
 * identity here other than a removed one, which is forgotten, the person's
 * key with it: the computer asks with a new device key. Keys that can't be
 * read are left for the recovery sheet, since a file that won't open now may
 * open once the key store answers. A request still alive is kept as it is.
 */
export async function ask(ctx: Context): Promise<IdentityResult> {
  const carrier = ctx.carrier()
  if (carrier === null) return refuse('no-workspace')
  const local = await localNow(ctx)
  if (local.kind === 'unreadable') return refuse('key-store')
  if (local.kind === 'identity' && !isRemoved(local.known, local.state.device)) return refuse('exists')
  const store = await storeForNew(ctx.store, null)
  if (isRefusal(store)) return store
  const pending = await pendingOf(ctx)
  if (pending !== null && ctx.clock() <= pending.at + REQUEST_LIFE_MS) return { ok: true }
  await forgetRequest(ctx)
  if (local.kind === 'identity') {
    removeState(ctx.dir)
    removeSealed(ctx.dir, 'person')
  }
  const device = new Secret(newSeed())
  try {
    return await makeAsk(ctx, carrier, device)
  } finally {
    device.wipe()
  }
}

/** Cancels this computer's request. A computer with no identity forgets the device key it asked with. */
export async function cancelAsk(ctx: Context): Promise<IdentityResult> {
  await forgetRequest(ctx)
  if (readLocal(ctx.dir).kind === 'none') removeSealed(ctx.dir, 'device')
  return { ok: true }
}

/** The request this computer waits on, with its code key made once from the sealed words. Null when there is none, or the store is locked. */
async function pendingOf(ctx: Context): Promise<Pending | null> {
  if (ctx.memory.pending !== null) return ctx.memory.pending
  const asked = await openAsked(ctx)
  if (asked === null) return null
  ctx.memory.pending = { device: asked.device, at: asked.at, key: new Secret(await codeKey(asked.words, asked.device)) }
  return ctx.memory.pending
}

/**
 * Whether `record` approves the request `pending` waits on: approved while
 * the request was alive, by the approver's clock and with the allowance for
 * clocks that disagree, and sealed under its code key. The record's statement
 * was checked when it was read (it verifies and names this device).
 */
function approves(record: DeviceRecord, pending: Pending): boolean {
  const issued = timeOf(record.statement.issued_at)
  if (issued === null || issued < pending.at - CLOCK_SKEW_MS || issued > pending.at + REQUEST_LIFE_MS + CLOCK_SKEW_MS) return false
  return pending.key.use((key) => sealHolds(record, key))
}

/** Takes an approval: this computer is the person's from here on, holding no person key. */
function accept(ctx: Context, carrier: FolderCarrier, record: DeviceRecord, pending: Pending): void {
  writeKnown(ctx.dir, { v: 1, devices: [record], removals: [], holders: [] })
  // An approval comes from a computer whose sheet was confirmed (D15), so it counts as confirmed here too.
  writeState(ctx.dir, { v: 1, person: record.statement.issuer, device: pending.device, statement: record.statement, sheetConfirmed: true })
  carrier.deleteRequest(pending.device)
  removeSealed(ctx.dir, 'request')
  dropPending(ctx.memory)
}

/**
 * The tick's half on a computer that waits: deletes its request from the
 * folder once it ran out, and takes an approval when one is there. A request
 * that ran out still takes an approval made while it was alive, which a slow
 * sync can bring late.
 */
export async function awaitApproval(ctx: Context): Promise<void> {
  const carrier = ctx.carrier()
  if (carrier === null) return
  const pending = await pendingOf(ctx)
  if (pending === null) return
  if (ctx.clock() > pending.at + REQUEST_LIFE_MS) carrier.deleteRequest(pending.device)
  for (const person of carrier.persons()) {
    const record = carrier.record(person, pending.device)
    if (record !== null && approves(record, pending)) {
      accept(ctx, carrier, record, pending)
      return
    }
  }
}
