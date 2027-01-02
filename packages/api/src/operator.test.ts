// The operator of an instance that runs (docs/plans/operator.md): becoming it, and orders that
// hold from the next request with no restart. The refusals each route lists are in
// `contract.test.ts`. Here is what an order changes for everyone else. Every name is invented.

import type { OperatorOrder } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from './db/open.js'
import { makeStore } from './db/store.js'
import { orderHere } from './operator-orders.js'
import { addressOf, blockOf, claimOf, invitationOf, operatorClaimOf, orderOf, readOf } from './test-support/documents.js'
import { AT, day, DOMAIN, MINUTE, startTestInstance } from './test-support/instance.js'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop, removalOf } from './test-support/parties.js'

let instance: Awaited<ReturnType<typeof startTestInstance>>

// Cai runs the instance, and holds no handle on it.
beforeEach(async () => {
  instance = await startTestInstance()
  expect(await instance.client.claimInstance({ body: operatorClaimOf(instance.code(), { person: cai, by: caiLaptop }) })).toMatchObject({ ok: true })
})
afterEach(async () => {
  await instance.close()
})

const refused = (code: string) => ({ ok: false, code })
const byCai = { person: cai, by: caiLaptop }
const order = (given: OperatorOrder, how: object = byCai) => instance.client.orderInstance({ body: orderOf(given, how) })
const claimBea = (at = day(10)) => instance.client.claimHandle({ params: { name: 'bea' }, body: claimOf('bea', { author: bea, by: beaLaptop, at }) })
const claimAna = (at = day(10)) => instance.client.claimHandle({ params: { name: 'ana' }, body: claimOf('ana', { at }) })
const inviteAna = (at = day(12)) => {
  const body = invitationOf({ at })
  return instance.client.leaveInvitation({ params: addressOf(body), body })
}

describe('claiming an instance', () => {
  it('lets the operator take a handle, and the code works once', async () => {
    const claim = claimOf('cai', { author: cai, by: caiLaptop })
    expect(await instance.client.claimHandle({ params: { name: 'cai' }, body: claim })).toMatchObject({ ok: true })
    expect(await instance.client.claimInstance({ body: operatorClaimOf(instance.code()) })).toMatchObject(refused('wrong-code'))
    expect(await order({ do: 'read' }, {})).toMatchObject(refused('not-operator'))
    expect(await order({ do: 'read' })).toMatchObject({
      ok: true,
      value: { lists: { handles: expect.arrayContaining([{ subject: cai.key, added_at: expect.any(String) as string, name: 'cai' }]) as unknown } },
    })
  })

  it('prints a code only while nobody runs it, in one line of the log', () => {
    expect(instance.lines.filter((line) => line.includes('with the code'))).toHaveLength(1)
  })

  it('takes no order from a computer the operator removed', async () => {
    const removal = removalOf(caiLaptop, day(12))
    // Cai has no handle: the claim is what made the instance know them.
    expect(await instance.client.removeDevice({ params: { person: cai.key, device: caiLaptop.key }, body: removal })).toMatchObject({ ok: true })
    expect(await order({ do: 'read' })).toMatchObject(refused('removed'))
  })
})

describe('an order, from the next request on', () => {
  it('opens handles to a key, closes them, and opens them to anyone', async () => {
    expect(await claimBea()).toMatchObject(refused('registration-closed'))
    expect(await order({ do: 'list', list: 'handles', subject: bea.key })).toMatchObject({ ok: true })
    expect(await claimBea()).toMatchObject({ ok: true })
    const claim = claimOf('cai-two', { author: cai, by: caiLaptop })
    await order({ do: 'unlist', list: 'handles', subject: cai.key })
    expect(await instance.client.claimHandle({ params: { name: 'cai-two' }, body: claim })).toMatchObject(refused('registration-closed'))
    await order({ do: 'set', rule: 'handles', value: 'open' })
    expect(await instance.client.instance({})).toMatchObject({ value: { registration: 'open' } })
    expect(await instance.client.claimHandle({ params: { name: 'cai-two' }, body: claim })).toMatchObject({ ok: true })
  })

  it('bars a key: what it left goes, and it leaves nothing more until it is let in again', async () => {
    await claimAna()
    expect(await inviteAna()).toMatchObject({ ok: true })
    await order({ do: 'list', list: 'barred', subject: bea.key })
    expect(await instance.client.readInbox({ params: { person: ana.key }, body: readOf() })).toEqual({ ok: true, value: { invitations: [] } })
    expect(await inviteAna(day(13))).toMatchObject(refused('barred'))
    await order({ do: 'unlist', list: 'barred', subject: bea.key })
    expect(await inviteAna(day(13))).toMatchObject({ ok: true })
  })

  it('changes what one person may hold, and the instance says the new number', async () => {
    await claimAna()
    await order({ do: 'set', rule: 'blocks_per_author', value: 1 })
    expect(await instance.client.instance({})).toMatchObject({ value: { limits: { blocks_per_author: 1 } } })
    expect(await instance.client.writeBlocks({ body: { publish: [blockOf('one'), blockOf('two')] } })).toMatchObject(refused('over-quota'))
    await order({ do: 'set', rule: 'blocks_per_author', value: 2 })
    expect(await instance.client.writeBlocks({ body: { publish: [blockOf('one'), blockOf('two')] } })).toMatchObject({ ok: true })
  })
})

describe('a handle the operator lets go of', () => {
  const freed = () => order({ do: 'free-name', name: 'ana' })

  it('goes to whoever claims it next, and its old claim, which anyone can read, brings nobody back', async () => {
    await claimAna()
    expect(await freed()).toMatchObject({ ok: true })
    expect(await claimAna()).toMatchObject(refused('stale'))
    await order({ do: 'list', list: 'handles', subject: bea.key })
    const byBea = claimOf('ana', { author: bea, by: beaLaptop })
    expect(await instance.client.claimHandle({ params: { name: 'ana' }, body: byBea })).toMatchObject({ ok: true })
    expect(await instance.client.resolveHandle({ params: { name: 'ana' } })).toMatchObject({ value: { author: bea.key } })
  })

  it('stays barred to a claim its holder had dated ahead of the clock', async () => {
    const ahead = AT + 4 * MINUTE
    await claimAna(ahead)
    expect(await freed()).toMatchObject({ ok: true })
    instance.setClock(AT + 30 * MINUTE)
    expect(await claimAna(ahead)).toMatchObject(refused('stale'))
  })

  it('takes its holder’s inbox with it, and its holder asks the list again', async () => {
    await claimAna()
    await inviteAna()
    await order({ do: 'unlist', list: 'handles', subject: ana.key })
    expect(await freed()).toMatchObject({ ok: true })
    expect(await inviteAna(day(13))).toMatchObject(refused('not-registered'))
    instance.setClock(day(26))
    expect(await claimAna(day(25))).toMatchObject(refused('registration-closed'))
    const now = { person: cai, by: caiLaptop, at: day(26) }
    await order({ do: 'list', list: 'handles', subject: ana.key }, now)
    expect(await claimAna(day(25))).toMatchObject({ ok: true })
    const body = readOf({ at: day(26) })
    expect(await instance.client.readInbox({ params: { person: ana.key }, body })).toEqual({ ok: true, value: { invitations: [] } })
  })

  it('is refused while its holder has a node published, and a former one goes alone', async () => {
    await claimAna()
    await instance.client.claimHandle({ params: { name: 'ana-lima' }, body: claimOf('ana-lima', { at: day(11) }) })
    expect(await freed()).toMatchObject({ ok: true })
    expect(await claimAna()).toMatchObject(refused('stale'))
    await instance.client.writeBlocks({ body: { publish: [blockOf('one')] } })
    expect(await order({ do: 'free-name', name: 'ana-lima' })).toMatchObject(refused('conflict'))
    expect(await instance.client.resolveHandle({ params: { name: 'ana-lima' } })).toMatchObject({ ok: true })
    expect(await order({ do: 'free-name', name: 'nobody' })).toMatchObject(refused('not-found'))
  })
})

describe('the orders typed on the server', () => {
  const here = (words: string, store = makeStore(openDatabase(':memory:'))) => orderHere(words.split(' '), { store, domain: DOMAIN, at: AT })

  it('list several keys, and say how many without saying which', () => {
    const store = makeStore(openDatabase(':memory:'))
    const done = here(`list handles ${ana.key} ${bea.key}`, store)
    expect(done).toMatchObject({ ok: true, said: expect.stringContaining('keys listed for handles: 2') as string })
    expect(done.said).not.toContain(ana.key)
    expect(here('set rooms open', store).said).toContain('rooms: open')
    expect(here('set rooms_per_person 7', store).said).toContain('rooms_per_person: 7')
    expect(here('rules', store).said).toContain('rooms_per_person: 7')
  })

  it.each(['', 'sell', 'list handles', 'set handles anyone', 'set bytes_per_author many', 'set bytes_per_author 0', 'free-name Ana'])(
    'refuse "%s" and say what can be given',
    (words) => {
      expect(here(words)).toMatchObject({ ok: false, said: expect.stringContaining('The orders you can give') as string })
    },
  )

  it('add no key of a list that holds something else', () => {
    const store = makeStore(openDatabase(':memory:'))
    expect(here(`list rooms ${ana.key} bea`, store).ok).toBe(false)
    expect(store.keysListed('rooms')).toEqual([])
  })

  it('make a new code that replaces an operator', () => {
    const store = makeStore(openDatabase(':memory:'))
    const first = here('claim-code', store).said
    const second = here('claim-code', store).said
    expect(first).toMatch(/[0-9a-f]{32}/)
    expect(second).not.toBe(first)
  })

  it('say why a handle stays', () => {
    expect(here('free-name ana').said).toBe('Nobody here ever took that handle.')
  })
})

describe('an operator who is replaced', () => {
  it('gives no more orders once someone else used a later code', async () => {
    const later = instance.newCode()
    expect(await instance.client.claimInstance({ body: operatorClaimOf(later, { by: anaDesktop }) })).toMatchObject({ ok: true })
    expect(await order({ do: 'read' })).toMatchObject(refused('not-operator'))
    expect(await order({ do: 'read' }, { by: anaLaptop })).toMatchObject({ ok: true })
  })
})
