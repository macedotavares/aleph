// What asking again for a followed person's public nodes costs: one request
// with no body while nothing changed, and one more for each block that did.
// A real instance answers.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { publishedBlock, signBlock, signHandleClaim, signTombstone } from '@aleph/identity'
import { instanceClient } from '@aleph/shared/instance-api'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { clientFor } from '../published/client.js'
import { PublicLists } from './following.js'

const WALKS = '7c000000-0000-4000-8000-000000000016'
const RIVER = '7c000000-0000-4000-8000-000000000017'
const BOOKS = '7c000000-0000-4000-8000-000000000018'
const { seed, proof } = anaDesktop

/** Ten on a day of December 2026, in milliseconds. */
const day = (of: number): number => Date.UTC(2026, 11, of, 10)
const stamp = (of: number): string => `${new Date(day(of)).toISOString().slice(0, 19)}Z`

const blockOf = (id: string, { at = day(12), content = 'A list of bookshops', children = [] as string[] } = {}) =>
  signBlock(publishedBlock({ id, author: ana.key, content, children, createdAt: day(1), updatedAt: day(1), publishedAt: at }), seed, proof)
const goneOf = (id: string) => signTombstone({ id, author: ana.key, unpublishedAt: day(20) }, seed, proof)

let instance: ScratchInstance
let writer: ReturnType<typeof instanceClient>
beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
  writer = instanceClient({ origin: instance.origin })
  const claim = signHandleClaim({ name: 'ana', domain: instance.domain, author: ana.key, claimedAt: day(10) }, seed, proof)
  expect(await writer.claimHandle({ params: { name: 'ana' }, body: claim })).toMatchObject({ ok: true })
}, 30_000)
afterAll(() => instance.stop())

/** What the instance is asked while `run` runs: each request's address and the answer's status. */
async function asked<T>(run: (send: typeof fetch) => Promise<T>): Promise<[T, string[]]> {
  const seen: string[] = []
  const value = await run(async (input, init) => {
    const answer = await fetch(input, init)
    const address = input instanceof Request ? input.url : String(input)
    seen.push(`${address.includes('?') ? 'list' : 'block'} ${String(answer.status)}`)
    return answer
  })
  return [value, seen.sort()]
}

describe('a followed person’s public nodes, asked for again', () => {
  it('cost one request with no body while nothing changed, and a read of each block that did', async () => {
    const lists = new PublicLists()
    const look = (seen: Record<string, string> = {}) => asked((send) => lists.of(clientFor(instance.domain, send), ana.key, seen))
    const ids = (nodes: Awaited<ReturnType<typeof lists.of>>) => nodes?.map(({ reference, mark }) => [reference.id, mark])
    const write = async (body: Parameters<typeof writer.writeBlocks>[0]['body']) => {
      expect(await writer.writeBlocks({ body })).toMatchObject({ ok: true })
    }

    await write({ publish: [blockOf(WALKS, { children: [RIVER] }), blockOf(RIVER), blockOf(BOOKS)] })
    const [first, reads] = await look()
    expect(ids(first)).toEqual([
      [WALKS, 'new'],
      [BOOKS, 'new'],
    ])
    expect(reads).toEqual(['block 200', 'block 200', 'block 200', 'list 200'])

    // Nothing changed at the instance; what this person read meanwhile shows with no more asked.
    const [second, again] = await look({ [WALKS]: stamp(12) })
    expect(ids(second)).toEqual([
      [WALKS, null],
      [BOOKS, 'new'],
    ])
    expect(again).toEqual(['list 304'])

    await write({ publish: [blockOf(RIVER, { at: day(20), content: 'The river path' })], unpublish: [goneOf(BOOKS)] })
    const [third, moved] = await look({ [WALKS]: stamp(12), [BOOKS]: stamp(12) })
    expect(ids(third)).toEqual([[WALKS, 'updated']])
    expect(moved).toEqual(['block 200', 'list 200'])
  })

  it('are null while the instance doesn’t answer', async () => {
    expect(await new PublicLists().of(clientFor('localhost:1', fetch), ana.key, {})).toBeNull()
  })
})
