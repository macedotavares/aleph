// The tick (docs/plans/n1-identity.md, section 4.4): every 5 seconds and at
// every read of the state, the service looks at the open workspace's folder.
// A computer that waits takes its approval when one is there (`asking.ts`). A
// computer with an identity merges into `known.json` the records and removals
// of its person that it lacks and that verify, and writes into the folder
// those the folder lacks, so a workspace opened later receives them too.
// Approvals and removals are sets that only grow, so the merge is a union.
//
// The cost is three listings (requests, the person's devices and removals) and
// a read of each file whose name is new here; a file already known by its name
// is never read again.

import type { DeviceRecord, DeviceRemoval, PublicKeyHex } from '@aleph/shared'
import { awaitApproval } from './asking.js'
import { readLocal, type Context, type Local } from './context.js'
import type { FolderCarrier } from './folder-carrier.js'
import { writeKnown } from './store.js'

type Identity = Extract<Local, { kind: 'identity' }>

/** The documents among `keys` that `known` lacks and that verify, read through `read`. */
function newOnes<T>(keys: readonly PublicKeyHex[], have: ReadonlySet<PublicKeyHex>, read: (key: PublicKeyHex) => T | null): T[] {
  const found: T[] = []
  for (const key of keys) {
    if (have.has(key)) continue
    const document = read(key)
    if (document !== null) found.push(document)
  }
  return found
}

/** Merges the folder's records and removals of the person into `known.json`, and writes into the folder what it lacks. */
function exchange(ctx: Context, carrier: FolderCarrier, local: Identity): void {
  const { person } = local.state
  const { devices, removals } = local.known
  const recordKeys = carrier.recordKeys(person)
  const removalKeys = carrier.removalKeys(person)
  const newRecords: DeviceRecord[] = newOnes(recordKeys, new Set(devices.map((record) => record.statement.subject)), (key) => carrier.record(person, key))
  const newRemovals: DeviceRemoval[] = newOnes(removalKeys, new Set(removals.map((removal) => removal.subject)), (key) => carrier.removal(person, key))
  if (newRecords.length > 0 || newRemovals.length > 0) {
    writeKnown(ctx.dir, { v: 1, devices: [...devices, ...newRecords], removals: [...removals, ...newRemovals] })
  }
  const inFolder = new Set(recordKeys)
  for (const record of devices) if (!inFolder.has(record.statement.subject)) carrier.writeRecord(record)
  const removedInFolder = new Set(removalKeys)
  for (const removal of removals) if (!removedInFolder.has(removal.subject)) carrier.writeRemoval(removal)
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
