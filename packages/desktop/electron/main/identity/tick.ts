// The tick (docs/plans/n1-identity.md, section 4.4): every 5 seconds and at
// every read of the state, the service looks at the open workspace's folder.
// A computer that waits takes its approval when one is there (`asking.ts`). A
// computer with an identity merges into `known.json` the records, removals
// and holder statements of its person that it lacks and that verify, and
// makes sure the folder holds a valid copy of each one it knows, so a
// workspace opened later receives them too, and a file planted at one of
// their paths is written over. All three are sets that only grow, so the
// merge is a union.
//
// What it reads: the person's records by listing their folder, since a new
// computer's record can't be named beforehand, and each known device's removal
// and holder statement by its path, so no number of names planted in those
// folders can hide one. The lookups by path go first, before any listing could
// spend the pass's budget. The cost is two listings (requests, and the
// person's devices), two lookups per known device, and a stat of each file
// this computer knows: the carrier reads a file again only once its stat
// changes.

import type { DeviceHolder, DeviceRemoval, PublicKeyHex } from '@aleph/shared'
import { awaitApproval } from './asking.js'
import { readLocal, type Context, type Local } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { writeKnown, type KnownSet } from './store.js'

type Identity = Extract<Local, { kind: 'identity' }>

const subjectOf = (statement: { subject: PublicKeyHex }): PublicKeyHex => statement.subject

/** The documents of `devices` that `have` lacks, looked up by path through `read`. */
function lookUp<T extends { subject: PublicKeyHex }>(devices: Iterable<PublicKeyHex>, have: readonly T[], read: (device: PublicKeyHex) => T | null): T[] {
  const known = new Set(have.map(subjectOf))
  const found: T[] = []
  for (const device of devices) {
    if (known.has(device)) continue
    const document = read(device)
    if (document !== null) found.push(document)
  }
  return found
}

/** Merges the folder's records, removals and holder statements of the person into `known.json`, and makes sure the folder holds each one known. */
function exchange(ctx: Context, carrier: FolderCarrier, local: Identity): void {
  const { person, device: own } = local.state
  const { devices, removals, holders } = local.known
  const removal = (device: PublicKeyHex): DeviceRemoval | null => carrier.removal(person, device)
  const holder = (device: PublicKeyHex): DeviceHolder | null => carrier.holder(person, device)
  // The devices known before this tick first, by path, so no listing can spend the budget before them.
  const known = new Set([own, ...devices.map((record) => record.statement.subject)])
  const byPath = { removals: lookUp(known, removals, removal), holders: lookUp(known, holders, holder) }
  // Then the listing, and the same lookups for the devices it brought.
  const listed = carrier.records(person).filter((record) => !known.has(record.statement.subject))
  const brought = listed.map((record) => record.statement.subject)
  const merged: KnownSet = {
    v: 1,
    devices: [...devices, ...listed],
    removals: [...removals, ...byPath.removals, ...lookUp(brought, [], removal)],
    holders: [...holders, ...byPath.holders, ...lookUp(brought, [], holder)],
  }
  if (merged.devices.length + merged.removals.length + merged.holders.length > devices.length + removals.length + holders.length) writeKnown(ctx.dir, merged)
  for (const record of devices) carrier.writeRecord(record)
  for (const statement of removals) carrier.writeRemoval(statement)
  for (const statement of holders) carrier.writeHolder(statement)
}

/** Forgets the tries of requests no longer in the folder. */
function pruneTries(ctx: Context, carrier: FolderCarrier): void {
  if (ctx.memory.tries.size === 0) return
  const asking = new Set(carrier.requests(ctx.clock()).map((found) => found.request.device))
  for (const key of ctx.memory.tries.keys()) if (!asking.has(key.split(' ')[0] ?? '')) ctx.memory.tries.delete(key)
}

/** One tick: what the folder holds is taken in, and what this computer knows is written out. */
export async function tick(ctx: Context): Promise<void> {
  if (readLocal(ctx.dir).kind === 'none') await awaitApproval(ctx)
  const carrier = ctx.carrier()
  const local = readLocal(ctx.dir)
  if (carrier === null || local.kind !== 'identity') return
  exchange(ctx, carrier, local)
  pruneTries(ctx, carrier)
}
