import { relayConfigOf } from '@aleph/relay'
import { expect, it } from 'vitest'
import { openDatabase } from '../db/open.js'
import { makeStore } from '../db/store.js'
import { AT } from '../test-support/instance.js'
import { bea } from '../test-support/parties.js'
import { applyHere } from './operator.js'
import { relayRulesOver } from './rules.js'

// The relay keeps the one object it was given at its start and reads it at each message, so an
// order has to show in that same object. What the instance's own services read is in `operator.test.ts`.
it('the relay’s rules follow the operator’s orders, over the relay’s own variables', () => {
  const store = makeStore(openDatabase(':memory:'))
  const { config } = relayConfigOf({ ALEPH_RELAY_MAX_MEMBERS: '8' }, 'https://aleph.example')
  const rules = relayRulesOver(store, config)
  const { limits } = rules
  expect([rules.open, rules.keys, limits.rooms, limits.members]).toEqual(['listed', [], 100, 8])
  applyHere(store, { do: 'set', rule: 'rooms', value: 'open' }, AT)
  applyHere(store, { do: 'list', list: 'rooms', subject: bea.key }, AT)
  applyHere(store, { do: 'set', rule: 'rooms_per_person', value: 7 }, AT)
  expect([rules.open, rules.keys, limits.rooms, limits.members]).toEqual(['open', [bea.key], 7, 8])
  // The limits go to each device in the relay's welcome, as JSON.
  expect(JSON.stringify(limits)).toContain('"rooms":7')
  applyHere(store, { do: 'unlist', list: 'rooms', subject: bea.key }, AT)
  expect(rules.keys).toEqual([])
})
