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

/** The identity the folder already holds: the person whose first computer was set up earliest, and that computer's name. */
function folderIdentityOf(carrier: FolderCarrier): { person: PublicKeyHex; madeOn: string } | null {
  let first: DeviceRecord | null = null
  for (const person of carrier.persons()) {
    const records = carrier
      .recordKeys(person)
      .map((device) => carrier.record(person, device))
      .filter((record): record is DeviceRecord => record !== null && carrier.removal(person, record.statement.subject) === null)
    // A record with no seal is a computer that made the identity or typed its sheet; the first of those made it.
    const made = records.filter((record) => record.seal === null).sort(byTime)[0] ?? records.sort(byTime)[0]
    if (made !== undefined && (first === null || byTime(made, first) < 0)) first = made
  }
  return first === null ? null : { person: first.statement.issuer, madeOn: first.name }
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

/** The person's computers: this one first, then by when each was approved. A removed one carries when. */
function devicesOf(ctx: Context, local: Identity): IdentityDevice[] {
  const { state, known } = local
  const removedAt = new Map(known.removals.map((removal) => [removal.subject, removal.issued_at]))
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
  for (const device of carrier.requestKeys()) {
    const found = settled.has(device) ? null : carrier.request(device, at)
    const made = found === null ? null : timeOf(found.request.requested_at)
    if (found === null || made === null || !found.alive || triesLeft(ctx, found.request) <= 0) continue
    const { name, platform, requested_at } = found.request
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
