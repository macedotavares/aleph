// The orders that take a node down and put it back, given beside a running instance as the command on the server gives them:
// each is read by the next request. And the sentences an order is refused with.

import { afterEach, beforeEach, expect, it } from 'vitest'
import { blockOf, claimOf } from './test-support/documents.js'
import { day, DOMAIN, startTestInstance } from './test-support/instance.js'

const NODE = `https://${DOMAIN}/@ana/node`
const REASON = ['--reason', 'It lists where\n  people live.']

let instance: Awaited<ReturnType<typeof startTestInstance>>
const page = async (id = 'node') => {
  const answer = await fetch(`${instance.origin}/@ana/${id}`)
  return { status: answer.status, text: await answer.text() }
}

beforeEach(async () => {
  instance = await startTestInstance({}, [], { onDisk: true })
  await instance.client.claimHandle({ params: { name: 'ana' }, body: claimOf('ana') })
  await instance.client.writeBlocks({ body: { publish: [blockOf('node', { children: ['row'] }), blockOf('row', { content: 'Rua das Flores' })] } })
})
afterEach(() => instance.close())

it('takes a node down and lets it back while the instance runs', async () => {
  expect((await page()).text).toContain('Rua das Flores')
  expect(instance.order('takedown', NODE, ...REASON, '--note', 'Told of it by mail.')).toBe(`Taken down: ${NODE}, 2 nodes in all.`)

  for (const id of ['node', 'row']) {
    const gone = await page(id)
    expect(gone.status).toBe(403)
    expect(gone.text).toContain(`This node isn’t available. The people who run ${DOMAIN} took it down on 24 December 2026.`)
    expect(gone.text).toContain('<meta name="robots" content="noindex" />')
    expect(gone.text).not.toMatch(/Rua das Flores|where people live|by mail/)
  }
  expect(instance.order('takedowns')).toBe(`${NODE}\n  2026-12-24T12:00:00Z\n  Reason: It lists where people live.\n  Note: Told of it by mail.`)

  expect(instance.order('let-back', NODE)).toBe(`Let back: ${NODE}`)
  expect((await page()).status).toBe(200)
  expect(instance.order('takedowns')).toBe('Nothing is down.')
})

it('finds the node by a name its author had before', async () => {
  await instance.client.claimHandle({ params: { name: 'ana-lima' }, body: claimOf('ana-lima', { at: day(11) }) })
  instance.order('takedown', NODE, ...REASON)
  expect(instance.order('takedowns')).toContain(`https://${DOMAIN}/@ana-lima/node`)
  expect((await fetch(`${instance.origin}/@ana-lima/node`)).status).toBe(403)
})

it.each([
  [['takedown', NODE], 'Give a reason'],
  [['takedown', NODE, '--reason', ' '], 'Give a reason'],
  [['takedown', NODE, '--reason', 'a'.repeat(501)], 'at most 500 characters'],
  [['takedown', NODE, '--reason', 'It', 'lists'], 'in quotes'],
  [['takedown', `https://${DOMAIN}/@ana`, ...REASON], "isn't a node's address"],
  [['takedown', 'https://other.example/@ana/node', ...REASON], 'on other.example'],
  [['takedown', `https://${DOMAIN}/@bea/node`, ...REASON], 'Nobody on'],
  [['takedown', `https://${DOMAIN}/@ana/nowhere`, ...REASON], 'never held'],
  [['let-back', NODE], "isn't down by itself"],
  [['takedown', NODE, '--why', 'x'], "Unknown option '--why'"],
  [['takedown'], 'The orders you can give'],
  [['remove', NODE], 'The orders you can give'],
])('refuses %j', async (words, said) => {
  expect(() => instance.order(...words)).toThrow(said)
  expect((await page()).status).toBe(200)
})
