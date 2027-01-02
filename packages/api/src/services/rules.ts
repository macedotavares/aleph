// What the operator sets while the instance runs (docs/plans/operator.md): who may take a
// handle and open rooms, the keys they listed, and what one person may hold. Each is read from
// the database at the request it decides, so a change holds from the next one and nothing is
// kept in memory (CLAUDE.md, rule 9). Every other setting is the environment's (`config.ts`).

import type { RelayConfig } from '@aleph/relay'
import { type Admission, type InstanceRules, type KeyList, type PublicKeyHex, type RuleName } from '@aleph/shared'
import type { Store } from '../db/store.js'
import type { FixedSettings, InstanceSettings } from './settings.js'

/** What holds until the operator sets otherwise. */
const DEFAULT_RULES: InstanceRules = {
  handles: 'listed',
  rooms: 'listed',
  blocks_per_author: 100_000,
  bytes_per_author: 536_870_912,
  rooms_per_person: 100,
}

type RuleStore = Pick<Store, 'ruleText' | 'keyListed' | 'keysListed'>

const admission = (store: RuleStore, rule: 'handles' | 'rooms'): Admission => (store.ruleText(rule) as Admission | undefined) ?? DEFAULT_RULES[rule]
const count = (store: RuleStore, rule: Exclude<RuleName, 'handles' | 'rooms'>): number => Number(store.ruleText(rule) ?? DEFAULT_RULES[rule])

/** Every rule as it stands. */
export const rulesIn = (store: RuleStore): InstanceRules => ({
  handles: admission(store, 'handles'),
  rooms: admission(store, 'rooms'),
  blocks_per_author: count(store, 'blocks_per_author'),
  bytes_per_author: count(store, 'bytes_per_author'),
  rooms_per_person: count(store, 'rooms_per_person'),
})

/** The settings the services read: the environment's as they were at the start, and the operator's as they are now. */
export function settingsOver(store: RuleStore, fixed: FixedSettings): InstanceSettings {
  const listed = (list: KeyList) => (key: PublicKeyHex) => store.keyListed(list, key)
  return {
    ...fixed,
    get registration() {
      return admission(store, 'handles')
    },
    mayTakeHandle: (key) => admission(store, 'handles') === 'open' || listed('handles')(key),
    isBarred: listed('barred'),
    limits: {
      ...fixed.limits,
      get blocks_per_author() {
        return count(store, 'blocks_per_author')
      },
      get bytes_per_author() {
        return count(store, 'bytes_per_author')
      },
    },
  }
}

/** The relay's rules, with the operator's in the place of the relay's own variables. */
export const relayRulesOver = (store: RuleStore, config: RelayConfig): RelayConfig => ({
  ...config,
  get open() {
    return admission(store, 'rooms')
  },
  get keys() {
    return store.keysListed('rooms').map(({ key }) => key)
  },
  limits: {
    ...config.limits,
    get rooms() {
      return count(store, 'rooms_per_person')
    },
  },
})
