// What the Identity page shows (docs/plans/n1-identity.md, sections 4.1 and
// 4.6), worked out from app data and the open workspace's folder. Every
// record and removal it lists passed its check (`documents.ts`). It shows no
// request of another computer: a request is read only at the word its person
// types, when approving (docs/plans/n1-review2-fixes.md, section 4.4), so
// nothing a stranger writes to the folder reaches the page unproved. The
// display name is the one on the card in app data (`profile.ts`), which the
// tick keeps the later of the person's cards, believed only when it verifies.
// A computer approved a moment ago has no holder statement here yet, so the
// page also reads its approval in the folder, which carries the key sealed for
// it (#2262).

import type { IdentityDevice, IdentityView, KeyStoreKind, PublicKeyHex } from '@aleph/shared'
import { hasSealedRequest, outgoingOf } from './asking.js'
import { isRemoved, localNow, type Context, type Local } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { folderIdentityOf } from './folder-identity.js'
import { readCard } from './profile.js'

type Identity = Extract<Local, { kind: 'identity' }>

async function noneView(ctx: Context, keyStore: KeyStoreKind): Promise<IdentityView> {
  const carrier = ctx.carrier()
  // A passphrase store recorded and not unlocked: the page asks to unlock it, never to choose one.
  const locked = ctx.store.locked() && ctx.store.record() !== null
  return {
    available: true,
    status: 'none',
    keyStore,
    locked,
    workspaceOpen: carrier !== null,
    folderIdentity: carrier === null ? null : folderIdentityOf(carrier),
    request: await outgoingOf(ctx),
    requestLocked: locked && hasSealedRequest(ctx),
  }
}

/**
 * The devices that hold the person's key: each one a known holder statement
 * names, and each known device the open workspace's folder holds an approval
 * of by this person. That approval carries the key sealed for its device, so
 * the key is out for it from the moment the file is written, and the holder
 * statement reaches this computer only some seconds later. The tick deletes
 * the approval past its window, and the device then stops counting unless it
 * wrote its statement. A removed device is never one. Looking for the approval
 * costs one file check for each known device with no holder statement, and
 * none with no workspace open.
 */
function holderDevices(local: Identity, carrier: FolderCarrier | null): Set<PublicKeyHex> {
  const { state, known } = local
  const holders = new Set(known.holders.map((holder) => holder.subject).filter((device) => !isRemoved(known, device)))
  if (carrier === null) return holders
  for (const record of known.devices) {
    const device = record.statement.subject
    if (device === state.device || holders.has(device) || isRemoved(known, device)) continue
    if (carrier.approval(device)?.statement.issuer === state.person) holders.add(device)
  }
  return holders
}

/**
 * The person's computers: this one first, then by when each was approved. A
 * removed one carries when. A key this computer's data held before a recovery
 * is marked `earlier` until it is removed. Another computer holds the key when
 * it is among `holders`; this computer's row needs the key file and its own
 * holder statement here (`readLocal`), and no removal.
 */
function devicesOf(ctx: Context, local: Identity, holders: ReadonlySet<PublicKeyHex>): IdentityDevice[] {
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
      holdsKey: record.statement.subject === state.device ? local.holdsKey && !removedAt.has(state.device) : holders.has(record.statement.subject),
    }))
    .sort((a, b) => Number(b.thisDevice) - Number(a.thisDevice) || a.approvedAt.localeCompare(b.approvedAt) || a.device.localeCompare(b.device))
}

/**
 * How many computers hold the key (`holderDevices`). Every computer of the
 * identity merges the same statements from the folder, so each counts the
 * same, with one exception: a recovered computer leaves out its earlier keys,
 * which the others don't know as such. A reset key store or damaged data
 * loses that key for good, and counting it would hide the note that this
 * computer alone holds the key.
 */
function holdersOf(local: Identity, holders: ReadonlySet<PublicKeyHex>): number {
  const earlier = new Set(local.state.earlier)
  return [...holders].filter((device) => !earlier.has(device)).length
}

function identityView(ctx: Context, local: Identity, keyStore: KeyStoreKind): IdentityView {
  const { state, holdsKey } = local
  const removed = isRemoved(local.known, state.device)
  const name = readCard(ctx.dir, state.person, local.known.removals)?.profile.name
  const holders = holderDevices(local, ctx.carrier())
  return {
    available: true,
    status: removed ? 'removed' : 'ready',
    keyStore,
    locked: ctx.store.locked(),
    person: state.person,
    holdsKey,
    holders: holdersOf(local, holders),
    sheetConfirmed: state.sheetConfirmed,
    canShare: !removed && state.sheetConfirmed,
    ...(name === undefined ? {} : { name }),
    devices: devicesOf(ctx, local, holders),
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
