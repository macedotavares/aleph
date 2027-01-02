// The instances a person looks after, against a scratch instance (docs/plans/operator.md):
// claiming one with its code, an order, and how each of the person's computers learns of it.
// Every identity is a test computer's, and every name is invented.

import { rmSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { personOf, setUp, sharedWorld, type TestComputer } from '../identity/test-support.js'
import { readDomains, setOperated } from './account.js'
import { clientFor } from './client.js'
import { Operated } from './operator.js'

let instance: ScratchInstance
const roots: string[] = []

beforeAll(async () => {
  instance = await startScratchInstance()
}, 30_000)
beforeEach(async () => {
  await instance.restart({ wipe: true })
})
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
afterAll(async () => {
  await instance.stop()
})

/** A computer of its own person, what it knows of the instances they run, and how often that changed. */
async function someone(name: string) {
  const computer: TestComputer = sharedWorld(roots, Date.now).computer(name)
  await setUp(computer)
  const told = { times: 0 }
  const operated = new Operated({
    dir: computer.dir,
    identity: computer.service,
    clientFor: (domain) => clientFor(domain, fetch),
    clock: Date.now,
    changed: () => {
      told.times += 1
    },
  })
  return { computer, operated, told, person: personOf(computer) }
}

/** A code the server makes, as whoever runs it reads it there. */
const newCode = (): string => /[0-9a-f]{32}/.exec(instance.order('claim-code'))?.[0] ?? ''

it('claims an instance, changes it, and keeps which one it is', async () => {
  const { operated, told, person, computer } = await someone('ana-desk')
  expect(operated.of(person)).toEqual([])
  expect(await operated.claim(instance.domain, '0'.repeat(32), person)).toEqual({ ok: false, reason: 'wrong-code', domain: instance.domain })
  expect(operated.of(person)).toEqual([])

  expect(await operated.claim(instance.domain, newCode(), person)).toMatchObject({ ok: true, value: { lists: { handles: [{ subject: person }] } } })
  expect([operated.of(person), readDomains(computer.dir), told.times]).toEqual([[instance.domain], [instance.domain], 1])

  expect(await operated.order(instance.domain, { do: 'set', rule: 'rooms_per_person', value: 7 }, person)).toMatchObject({
    ok: true,
    value: { rules: { rooms_per_person: 7 } },
  })
  expect(instance.order('rules')).toContain('rooms_per_person: 7')
  expect(told.times).toBe(1)
})

it('lets go of an instance someone else claimed since, and learns of one it runs already', async () => {
  const ana = await someone('ana-desk')
  const bea = await someone('bea-desk')
  await ana.operated.claim(instance.domain, newCode(), ana.person)
  await bea.operated.claim(instance.domain, newCode(), bea.person)

  await ana.operated.learn([instance.domain], ana.person)
  expect([ana.operated.of(ana.person), ana.told.times]).toEqual([[], 2])

  // As another computer of Bea's would, which used the instance and never claimed it.
  setOperated(bea.computer.dir, instance.domain, null)
  await bea.operated.learn([instance.domain], bea.person)
  expect(bea.operated.of(bea.person)).toEqual([instance.domain])
})

it('keeps an instance that doesn’t answer', async () => {
  const { operated, person } = await someone('ana-desk')
  await operated.claim(instance.domain, newCode(), person)
  await instance.halt()
  expect(await operated.order(instance.domain, { do: 'read' }, person)).toMatchObject({ ok: false, reason: 'unreachable' })
  expect(operated.of(person)).toEqual([instance.domain])
})
