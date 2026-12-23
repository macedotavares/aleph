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
// The cost is four listings (requests, and the person's devices, removals and
// holders), a read of each file whose name is new here, and a stat of each
// file this computer knows: the carrier reads a known file again only once
// its stat changes.

import type { PublicKeyHex } from '@aleph/shared'
import { awaitApproval } from './asking.js'
import { readLocal, type Context, type Local } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { writeKnown, type KnownSet } from './store.js'

type Identity = Extract<Local, { kind: 'identity' }>

/** The documents among `keys` that `have` lacks and that verify, read through `read`. */
function newOnes<T>(keys: readonly PublicKeyHex[], have: readonly T[], subjectOf: (document: T) => PublicKeyHex, read: (key: PublicKeyHex) => T | null): T[] {
  const known = new Set(have.map(subjectOf))
  const found: T[] = []
  for (const key of keys) {
    if (known.has(key)) continue
    const document = read(key)
    if (document !== null) found.push(document)
  }
  return found
}

/** Merges the folder's records, removals and holder statements of the person into `known.json`, and makes sure the folder holds each one known. */
function exchange(ctx: Context, carrier: FolderCarrier, local: Identity): void {
  const { person } = local.state
  const { devices, removals, holders } = local.known
  const subject = (statement: { subject: PublicKeyHex }): PublicKeyHex => statement.subject
  const merged: KnownSet = {
    v: 1,
    devices: [
      ...devices,
      ...newOnes(
        carrier.recordKeys(person),
        devices,
        (record) => record.statement.subject,
        (key) => carrier.record(person, key),
      ),
    ],
    removals: [...removals, ...newOnes(carrier.removalKeys(person), removals, subject, (key) => carrier.removal(person, key))],
    holders: [...holders, ...newOnes(carrier.holderKeys(person), holders, subject, (key) => carrier.holder(person, key))],
  }
  if (merged.devices.length + merged.removals.length + merged.holders.length > devices.length + removals.length + holders.length) writeKnown(ctx.dir, merged)
  for (const record of devices) carrier.writeRecord(record)
  for (const removal of removals) carrier.writeRemoval(removal)
  for (const holder of holders) carrier.writeHolder(holder)
}

/** Forgets the tries of requests no longer in the folder. */
function pruneTries(ctx: Context, carrier: FolderCarrier): void {
  if (ctx.memory.tries.size === 0) return
  const asking = new Set(carrier.requestKeys())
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
