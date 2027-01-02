// What an instance's operator chose, as the services read it: what the environment holds
// (`FixedSettings`) and what the operator sets while the instance runs (`rules.ts`).

import type { InstanceInfo, InstanceLimits, PublicKeyHex } from '@aleph/shared'

/** What the environment holds, read once at the start (`config.ts`). */
export interface FixedSettings extends Omit<InstanceSettings, 'registration' | 'mayTakeHandle' | 'isBarred' | 'limits'> {
  limits: Omit<InstanceSettings['limits'], 'blocks_per_author' | 'bytes_per_author'>
}

export interface InstanceSettings {
  /** The host people reach the instance at, which every claim and release must name. */
  domain: string
  /** `listed` gives a name only to a key the operator listed, and `open` to any key. */
  registration: InstanceInfo['registration']
  /** Whether someone with no handle here may take one. */
  mayTakeHandle: (key: PublicKeyHex) => boolean
  /** Names nobody may claim. */
  reservedNames: readonly string[]
  /** Whether the operator barred the key, so that no inbox here takes its invitations. */
  isBarred: (key: PublicKeyHex) => boolean
  /** Every limit, the inbox's three among them: this instance has an inbox, and always tells them. */
  limits: Required<InstanceLimits>
  /** How long a wait for a change in an inbox is held, in seconds, and how many one person may hold at once. */
  waits: { seconds: number; perPerson: number }
}
