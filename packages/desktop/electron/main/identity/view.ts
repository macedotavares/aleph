// What the Identity page shows (docs/plans/n1-identity.md, sections 4.1 and
// 4.6), worked out from app data and the open workspace's folder. Every
// record, removal and request it lists passed its check (`documents.ts`).

import {
  REQUEST_LIFE_MS,
  type DeviceRecord,
  type IdentityDevice,
  type IdentityView,
  type IncomingRequest,
  type KeyStoreKind,
  type PublicKeyHex,
} from '@aleph/shared'
import { stampOf, timeOf } from '@aleph/identity'
import { outgoingOf } from './asking.js'
import { isRemoved, localNow, type Context, type Local } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { triesLeft } from './holding.js'

type Identity = Extract<Local, { kind: 'identity' }>

/** The most incoming requests shown at once. */
const SHOWN_REQUESTS = 5

const byTime = (a: DeviceRecord, b: DeviceRecord): number => a.statement.issued_at.localeCompare(b.statement.issued_at)

type FolderIdentity = Extract<IdentityView, { status: 'none' }>['folderIdentity']

/** The record of the computer that made `person`'s identity, among its records that verify and were not removed, or null when none stands. */
function madeOn(carrier: FolderCarrier, person: PublicKeyHex): DeviceRecord | null {
  const records = carrier.records(person)
  // A record with no seal is a computer that made the identity or typed its sheet; the first of those made it.
  const inOrder = [...records.filter((record) => record.seal === null).sort(byTime), ...records.filter((record) => record.seal !== null).sort(byTime)]
  return inOrder.find((record) => carrier.removal(person, record.statement.subject) === null) ?? null
}

/**
 * The identity the folder already holds, and the computer it was made on. A
 * name is shown only when the whole folder was read and one person alone has
 * a record there that stands. When two compete, both fields are null: a record
 * is signed by its own person, so anyone can plant one under a key of their
 * own and backdate it, and no rule among people can pick the real one.
 */
function folderIdentityOf(carrier: FolderCarrier): FolderIdentity {
  const found: DeviceRecord[] = []
  for (const person of carrier.persons()) {
    const made = madeOn(carrier, person)
    if (made !== null) found.push(made)
    if (found.length > 1) break
  }
  const [only] = found
  if (only === undefined) return carrier.complete() ? null : { person: null, madeOn: null }
  return found.length === 1 && carrier.complete() ? { person: only.statement.issuer, madeOn: only.name } : { person: null, madeOn: null }
}

async function noneView(ctx: Context, keyStore: KeyStoreKind): Promise<IdentityView> {
  const carrier = ctx.carrier()
  return {
    available: true,
    status: 'none',
    keyStore,
    // A passphrase store recorded and not unlocked: the page asks to unlock it, never to choose one.
    locked: ctx.store.locked() && ctx.store.record() !== null,
    workspaceOpen: carrier !== null,
    folderIdentity: carrier === null ? null : folderIdentityOf(carrier),
    request: await outgoingOf(ctx),
  }
}

/**
 * The person's computers: this one first, then by when each was approved. A
 * removed one carries when. A key this computer's data held before a recovery
 * is marked `earlier` until it is removed.
 */
function devicesOf(ctx: Context, local: Identity): IdentityDevice[] {
  const { state, known } = local
  const removedAt = new Map(known.removals.map((removal) => [removal.subject, removal.issued_at]))
  const earlier = new Set(state.earlier)
  const records = known.devices.some((record) => record.statement.subject === state.device)
    ? known.devices
    : [{ v: 1 as const, statement: state.statement, name: ctx.deviceName, platform: ctx.platform, seal: null }, ...known.devices]
  return records
    .map((record) => ({
      device: record.statement.subject,
      name: record.name,
      platform: record.platform,
      approvedAt: record.statement.issued_at,
      thisDevice: record.statement.subject === state.device,
      removedAt: removedAt.get(record.statement.subject) ?? null,
      earlier: earlier.has(record.statement.subject) && !removedAt.has(record.statement.subject),
    }))
    .sort((a, b) => Number(b.thisDevice) - Number(a.thisDevice) || a.approvedAt.localeCompare(b.approvedAt) || a.device.localeCompare(b.device))
}

/**
 * The computers that hold the key: each with a holder statement and no
 * removal. Every computer of the identity merges the same statements from
 * the folder, so each counts the same.
 */
function holdersOf(local: Identity): number {
  return new Set(local.known.holders.map((holder) => holder.subject).filter((device) => !isRemoved(local.known, device))).size
}

/** The requests in the folder this computer could approve: alive, with tries left, from devices neither approved nor removed. */
function incomingOf(ctx: Context, local: Identity): IncomingRequest[] {
  const carrier = ctx.carrier()
  if (carrier === null) return []
  const at = ctx.clock()
  const settled = new Set([...local.known.devices.map((record) => record.statement.subject), ...local.known.removals.map((removal) => removal.subject)])
  const requests: IncomingRequest[] = []
  for (const found of carrier.requests(at)) {
    const { device, name, platform, requested_at } = found.request
    const made = timeOf(requested_at)
    if (settled.has(device) || made === null || !found.alive || triesLeft(ctx, found.request) <= 0) continue
    requests.push({ device, name, platform, requestedAt: requested_at, expiresAt: stampOf(made + REQUEST_LIFE_MS), triesLeft: triesLeft(ctx, found.request) })
  }
  return requests.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).slice(0, SHOWN_REQUESTS)
}

function identityView(ctx: Context, local: Identity, keyStore: KeyStoreKind): IdentityView {
  const { state, holdsKey } = local
  const removed = isRemoved(local.known, state.device)
  return {
    available: true,
    status: removed ? 'removed' : 'ready',
    keyStore,
    locked: ctx.store.locked(),
    person: state.person,
    holdsKey,
    holders: holdersOf(local),
    sheetConfirmed: state.sheetConfirmed,
    canShare: !removed && state.sheetConfirmed,
    devices: devicesOf(ctx, local),
    requests: holdsKey && !removed ? incomingOf(ctx, local) : [],
  }
}

/** What the page shows now. */
export async function viewOf(ctx: Context): Promise<IdentityView> {
  const keyStore = ctx.store.kind
  if (keyStore === 'system' && !(await ctx.store.available())) return { available: true, status: 'unavailable', keyStore }
  const local = await localNow(ctx)
  if (local.kind === 'none') return noneView(ctx, keyStore)
  if (local.kind === 'unreadable') return { available: true, status: 'unreadable', keyStore }
  return identityView(ctx, local, keyStore)
}
