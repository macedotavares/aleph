// The devices that have signed what the instance keeps, and the removals it holds (the N3
// plan's section 4.8). A removal is permanent, so no function takes one back. A statement and
// a removal count toward the quota of their person (`quota.ts`).

import { stampOf, verifyStatement } from '@aleph/identity'
import {
  statementProblems,
  type DeviceRemoval,
  type DevicesAnswer,
  type DeviceStatement,
  type InstanceLimits,
  type PublicKeyHex,
  type RemovalAnswer,
  type SignerProof,
  type Statement,
} from '@aleph/shared'
import type { Store } from '../db/store.js'
import { aheadOfClock, bytesOf, documentIn, storable } from './documents.js'
import { overQuota } from './quota.js'
import { accept, refuse, type ServiceResult } from './result.js'

/** A person's device, as a removal's address names it. */
interface DeviceAddress {
  person: PublicKeyHex
  device: PublicKeyHex
}

/** The person a document says vouches for its signer, when it says one. No signature is checked. */
function issuerOf(value: unknown): string | undefined {
  const issuer = (value as { signer?: { statement?: { issuer?: unknown } } } | null | undefined)?.signer?.statement?.issuer
  return typeof issuer === 'string' ? issuer : undefined
}

/**
 * Stores the removal `body` at `path`. The checks run in this order: a statement's shape
 * (`malformed`), a removal that its issuer signed (`bad-statement`), its size (`too-large`),
 * the path's person and device (`address-mismatch`), the clock (`ahead-of-clock`), and a
 * person the instance knows (`not-registered`), so that a stranger can't fill the table. The
 * first removal of a device stays, and a later one answers `unchanged`. A new one that would
 * take its person over the quota answers `over-quota`.
 */
function storeRemoval(store: Store, limits: InstanceLimits, path: DeviceAddress, body: unknown, at: number): ServiceResult<RemovalAnswer> {
  if (statementProblems(body).length > 0) return refuse('malformed')
  const removal = body as Statement<string>
  if (!verifyStatement(removal) || removal.purpose !== 'device-removal') return refuse('bad-statement')
  const kept = storable(removal, limits.block_bytes)
  if (!kept.ok) return kept
  if (removal.issuer !== path.person || removal.subject !== path.device) return refuse('address-mismatch')
  if (aheadOfClock(removal.issued_at, at)) return refuse('ahead-of-clock')
  if (!store.personKnown(path.person)) return refuse('not-registered')
  return store.transaction(() => {
    const stored = store.putRemoval(path.person, path.device, kept.value, stampOf(at))
    if (stored && overQuota(store, limits, [path.person])) return refuse('over-quota')
    return accept<RemovalAnswer>({ result: stored ? 'stored' : 'unchanged' })
  })
}

export function makeSigners(store: Store, limits: InstanceLimits) {
  return {
    /** The removals to check a document with: those of the person its statement names. */
    removalsFor(value: unknown): DeviceRemoval[] {
      const person = issuerOf(value)
      return person === undefined ? [] : store.removalsOf(person).map((bytes) => documentIn(bytes) as DeviceRemoval)
    },
    isRemoved: (person: PublicKeyHex, device: PublicKeyHex): boolean => store.removalAt(person, device) !== undefined,
    /**
     * Keeps the statement of a document the instance accepted, when it is the first of that
     * device, and answers whether it was. A caller then asks `overQuota` for its person.
     */
    noteDevice: (proof: SignerProof, at: number): boolean => store.putDevice(proof.statement.issuer, proof.device, bytesOf(proof.statement), stampOf(at)),
    storeRemoval: (path: DeviceAddress, body: unknown, at: number) => storeRemoval(store, limits, path, body, at),
    /** The statements seen for a person and the removals held, both empty for someone the instance never saw. */
    devicesOf: (person: PublicKeyHex): ServiceResult<DevicesAnswer> =>
      accept({
        person,
        statements: store.devicesOf(person).map((bytes) => documentIn(bytes) as DeviceStatement),
        removals: store.removalsOf(person).map((bytes) => documentIn(bytes) as DeviceRemoval),
      }),
    /** The stored removal of one device, as its bytes, for a reader that asks by the signer's key. */
    removalOf(path: DeviceAddress): ServiceResult<Uint8Array> {
      const removal = store.removalAt(path.person, path.device)
      return removal === undefined ? refuse('not-found') : accept(removal)
    },
  }
}

export type Signers = ReturnType<typeof makeSigners>
