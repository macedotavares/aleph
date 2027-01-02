// The thread that makes the indexes of other people's nodes
// (docs/plans/network-2-links.md, section 8): it hands over the index the main
// process would make, a failure keeps the author's words to itself, and a thread
// that can't run costs the reader nothing. Every name and text is invented.

import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WALKS_ROWS, at, copyOf, signed } from '../../../test-support/remote-node.js'
import { getChildren } from '../services/child-rows.js'
import { indexesHere, startIndexThread, type IndexBuilds } from './index-builds.js'
import { openIndex, type IndexBuilt } from './node-index.js'

const SHIM = resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs')
let thread: IndexBuilds | null = null

beforeEach(() => {
  // The thread's TypeScript runs through tsx, by a shim that registers it.
  process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, 'index-worker.ts')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  thread?.stop()
  thread = null
  vi.restoreAllMocks()
})

/** What an index holds of the author's, and what tells it from a newer copy's. The anchors every index has carry the time it was made. */
function held({ image, reads, lists }: IndexBuilt): unknown {
  const { db } = openIndex({ image })
  const tables = ['blocks', 'placements', 'block_tags', 'block_properties', 'block_property_values', 'property_definitions', 'block_links']
  const rows = tables.map((table) =>
    db
      .prepare(`SELECT * FROM ${table}`)
      .all()
      .filter((row) => JSON.stringify(row).includes('remote:')),
  )
  db.close()
  expect(rows[0]).not.toEqual([])
  return { rows, reads, lists }
}

describe('the thread of other people’s nodes', () => {
  it('makes the index the main process would, for each of several asked for together', async () => {
    thread = startIndexThread(SHIM)
    const other = copyOf([signed({ id: 'walks', content: 'Another list' })])
    const [walks, second] = await Promise.all([thread.build(copyOf(WALKS_ROWS)), thread.build(other)])
    expect(held(walks)).toEqual(held(await indexesHere.build(copyOf(WALKS_ROWS))))
    expect(held(second)).toEqual(held(await indexesHere.build(other)))
  }, 30_000)

  it('tells of a failure by its name, without a word of the author’s, and makes the next one', async () => {
    thread = startIndexThread(SHIM)
    const broken = copyOf([signed({ id: 'walks', content: 'A private word' })])
    const made = thread.build({ ...broken, blocks: new Map([['walks', { block: { id: 'walks', content: 'A private word' } } as never]]) })
    await expect(made).rejects.toThrow(/^\w*Error$/u)
    expect(texts(await thread.build(copyOf(WALKS_ROWS)))).not.toEqual([])
  }, 30_000)

  it('leaves the index to the main process when it can’t run', async () => {
    thread = startIndexThread(resolve(import.meta.dirname, 'no-such-worker.js'))
    expect(held(await thread.build(copyOf(WALKS_ROWS)))).toEqual(held(await indexesHere.build(copyOf(WALKS_ROWS))))
  })

  it('makes nothing once the workspace closed', async () => {
    thread = startIndexThread(SHIM)
    const waiting = thread.build(copyOf(WALKS_ROWS))
    thread.stop()
    await expect(waiting).rejects.toThrow('closed')
  })
})

function texts(built: IndexBuilt): string[] {
  const ctx = openIndex(built)
  const rows = getChildren(ctx, at('walks')).map((row) => row.block.content)
  ctx.db.close()
  return rows
}
