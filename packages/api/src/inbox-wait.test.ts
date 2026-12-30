// The wait for a change in an inbox (docs/formats/instance-api.md, Waiting for a change), over a
// running instance and the real client: answered at once without a mark, within a second or two
// of an invitation that lands while it is held, `quiet` once its time is up, and held to its
// limits: a person's count of waits, a request that isn't theirs, a copy of one it answered and a
// mark of the wrong form. The mark itself is read at the store, beside each change an inbox takes.
// Every name and title is invented.

import { afterEach, describe, expect, it } from 'vitest'
import type { InboxReadRequest } from '@aleph/shared'
import { addressOf, claimNames, claimOf, deleteOf, invitationOf, newInstance, readOf } from './test-support/documents.js'
import { AT, startTestInstance } from './test-support/instance.js'
import { bea, beaLaptop, cai, caiLaptop } from './test-support/parties.js'

type Instance = Awaited<ReturnType<typeof startTestInstance>>
const instances: Instance[] = []
const anasInbox = { person: readOf().read.person }

afterEach(async () => {
  for (const instance of instances.splice(0)) await instance.close()
})

/** An instance on which Ana goes by a name, with `env` over its defaults. */
async function started(env: Record<string, string> = {}): Promise<Instance> {
  const instance = await startTestInstance(env)
  instances.push(instance)
  const claimed = await instance.client.claimHandle({ params: { name: 'ana' }, body: claimOf('ana') })
  expect(claimed.ok).toBe(true)
  return instance
}

/** Ana's wait from the mark `after`, signed afresh unless `body` is given, with the time it took to answer. */
async function wait(instance: Instance, after?: number, { body = readOf(), signal }: { body?: InboxReadRequest; signal?: AbortSignal } = {}) {
  const started = performance.now()
  const query = after === undefined ? {} : { query: { after: String(after) } }
  const answer = await instance.client.waitInbox({ params: anasInbox, body, ...query, ...(signal === undefined ? {} : { signal }) })
  return { answer: answer.ok ? answer.value : answer.code, ms: performance.now() - started }
}

/** Bea leaves Ana an invitation for a room of her own. */
async function invite(instance: Instance, room?: string): Promise<void> {
  const invitation = invitationOf(room === undefined ? {} : { room })
  const left = await instance.client.leaveInvitation({ params: addressOf(invitation), body: invitation })
  expect(left.ok).toBe(true)
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

describe('a wait for a change in an inbox', () => {
  it('answers at once with the inbox’s mark when it names none, or one the inbox has moved past', async () => {
    const instance = await started()
    expect((await wait(instance)).answer).toEqual({ result: 'changed', mark: 0 })
    await invite(instance)
    expect((await wait(instance)).answer).toEqual({ result: 'changed', mark: 1 })
    const late = await wait(instance, 0)
    expect([late.answer, late.ms < 500]).toEqual([{ result: 'changed', mark: 1 }, true])
  })

  it('answers within a second or two of an invitation that lands while it is held', async () => {
    const instance = await started()
    const held = wait(instance, 0)
    await pause(300)
    await invite(instance)
    const { answer, ms } = await held
    expect(answer).toEqual({ result: 'changed', mark: 1 })
    expect(ms).toBeLessThan(2500)
  })

  it('answers `quiet` with the same mark once its time is up, and nothing changed', async () => {
    const instance = await started({ ALEPH_INBOX_WAIT_SECONDS: '1' })
    const { answer, ms } = await wait(instance, 0)
    expect(answer).toEqual({ result: 'quiet', mark: 0 })
    expect(ms).toBeGreaterThanOrEqual(1000)
    expect(ms).toBeLessThan(2500)
  })

  it('holds a person to their count of waits, and frees the place of one whose client hung up', async () => {
    const instance = await started({ ALEPH_INBOX_WAITS_PER_PERSON: '2' })
    const [first, second] = [new AbortController(), new AbortController()]
    const held = [wait(instance, 0, { signal: first.signal }), wait(instance, 0, { signal: second.signal })]
    await pause(300)
    expect((await wait(instance, 0)).answer).toBe('over-quota')
    first.abort()
    await pause(300)
    // The place is free again, and the wait that takes it hears the next invitation.
    const third = wait(instance, 0)
    await pause(300)
    await invite(instance)
    expect((await third).answer).toEqual({ result: 'changed', mark: 1 })
    expect((await held[1])?.answer).toEqual({ result: 'changed', mark: 1 })
    expect((await held[0])?.answer).toBe('unreachable')
  })

  it('counts nothing for a wait that ran its time, once the clock has passed its end', async () => {
    const instance = await started({ ALEPH_INBOX_WAIT_SECONDS: '1', ALEPH_INBOX_WAITS_PER_PERSON: '1' })
    expect((await wait(instance, 0)).answer).toEqual({ result: 'quiet', mark: 0 })
    // The clock stands still in this test, so the row of the wait that ran its time still counts.
    expect((await wait(instance, 0)).answer).toBe('over-quota')
    instance.setClock(AT + 2000)
    expect((await wait(instance, 0, { body: readOf({ at: AT + 2000 }) })).answer).toEqual({ result: 'quiet', mark: 0 })
  })

  it('refuses a request whose signature fails, one from someone else, and a copy of one it answered', async () => {
    const instance = await started()
    const asked = readOf()
    const tampered = { ...asked, sig: `${asked.sig.startsWith('0') ? '1' : '0'}${asked.sig.slice(1)}` }
    expect((await wait(instance, undefined, { body: tampered })).answer).toBe('bad-signature')
    expect((await wait(instance, undefined, { body: readOf({ by: caiLaptop }) })).answer).toBe('wrong-person')
    expect((await wait(instance, undefined, { body: asked })).answer).toEqual({ result: 'changed', mark: 0 })
    expect((await wait(instance, undefined, { body: asked })).answer).toBe('replayed')
    // A request that waited can't read the inbox either.
    const read = await instance.client.readInbox({ params: anasInbox, body: asked })
    expect(read.ok ? 'read' : read.code).toBe('replayed')
    // Someone with no name here has no inbox to wait on.
    const cais = await instance.client.waitInbox({ params: { person: cai.key }, body: readOf({ person: cai, by: caiLaptop }) })
    expect(cais.ok ? 'waited' : cais.code).toBe('not-registered')
  })

  it('refuses a mark that is no whole number of at most 16 digits', async () => {
    const instance = await started()
    for (const after of ['01', '-1', '1.5', 'seven', '12345678901234567']) {
      const response = await fetch(`${instance.origin}/v1/people/${anasInbox.person}/inbox/wait?after=${after}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(readOf()),
      })
      expect([after, response.status]).toEqual([after, 400])
    }
  })
})

describe('the mark of an inbox', () => {
  it('rises with each change to the inbox, and not for an invitation sent again or one refused', () => {
    const on = newInstance({ invitations_per_inbox: 1 })
    claimNames(on)
    const mark = () => on.store.inboxMark(anasInbox.person)
    const held = invitationOf()
    expect(mark()).toBe(0)
    expect(on.inbox.leave(addressOf(held), held, AT).ok).toBe(true)
    expect(mark()).toBe(1)
    // The same invitation again changes nothing.
    expect(on.inbox.leave(addressOf(held), held, AT).ok).toBe(true)
    expect(mark()).toBe(1)
    // A second one finds the inbox full, and its transaction is undone with what it raised.
    const another = invitationOf({ room: bea.key })
    expect(on.inbox.leave(addressOf(another), another, AT)).toMatchObject({ ok: false, error: { code: 'inbox-full' } })
    expect(mark()).toBe(1)
    // The person's delete keeps a row, changed; the sender's takes it.
    expect(on.inbox.delete(addressOf(held), deleteOf(held), AT).ok).toBe(true)
    expect(mark()).toBe(2)
    expect(on.inbox.delete(addressOf(held), deleteOf(held, { by: beaLaptop }), AT).ok).toBe(true)
    expect(mark()).toBe(3)
    // Another person's inbox has a mark of its own.
    expect(on.store.inboxMark(bea.key)).toBe(0)
  })
})
