// What an instance's operator chose, as the services read it.

import type { InstanceInfo, InstanceLimits, PublicKeyHex } from '@aleph/shared'

export interface InstanceSettings {
  /** The host people reach the instance at, which every claim and release must name. */
  domain: string
  /** `listed` gives a first name only to a key of `registrationKeys`, and `open` to any key. */
  registration: InstanceInfo['registration']
  registrationKeys: readonly PublicKeyHex[]
  /** Names nobody may claim. */
  reservedNames: readonly string[]
  /** Keys whose invitations no inbox here takes. */
  barredKeys: readonly PublicKeyHex[]
  /** Every limit, the inbox's three among them: this instance has an inbox, and always tells them. */
  limits: Required<InstanceLimits>
  /** How long a wait for a change in an inbox is held, in seconds, and how many one person may hold at once. */
  waits: { seconds: number; perPerson: number }
}
