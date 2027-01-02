// What the index of another person's node costs the main process
// (docs/plans/network-2-links.md, section 8, What it costs): made for a node of
// 41 rows and for one of 5,000, the most Aleph keeps, for a node that names as
// many tags, values and places as the limits take, and what the calls about the
// reader's own rows pay to be told from the calls about it. The headings are
// read in pieces, so their number is the longest piece; the load runs whole.
//
// On demand, with the perf suite: ALEPH_PERF=1 (pnpm test:perf index-read-perf), on
// the Mac, never while EA15's measuring lock is held. Each number is logged.
// Every name and text is invented.

import { loadavg } from 'node:os'
import { performance } from 'node:perf_hooks'
import { NODE_BLOCKS_MOST, namesRemoteId, type SignedBlock } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { at, copyOf, signed } from '../../../test-support/remote-node.js'
import { getChildren } from '../services/child-rows.js'
import { nodeHeadings, nodeIndex } from './node-index.js'

const round = (ms: number): number => Math.round(ms * 100) / 100
const log = (line: string): void => {
  console.log(`MEASURED ${line}, load ${round(loadavg()[0] ?? 0)}`)
}
/** A piece is stopped at 20 ms, and its last step and a collection of memory come on top. */
const UNIT_LINE_MS = 60
const TEXT = 'a lantern by the orchard wall, with a second clause to give it an ordinary length'

/** A node of `rows` blocks, ten under each, every fifth with a tag and two properties. */
function ordinary(rows: number): SignedBlock[] {
  const name = (n: number): string => (n === 0 ? 'walks' : `row-${n}`)
  return Array.from({ length: rows }, (_, n) =>
    signed({
      id: name(n),
      content: `Entry ${n}: ${TEXT}`,
      children: Array.from({ length: 10 }, (_, i) => n * 10 + i + 1)
        .filter((child) => child < rows)
        .map(name),
      ...(n % 5 === 0
        ? {
            tags: ['entry'],
            properties: [
              { name: 'Rating', values: [{ type: 'number' as const, raw: String(n) }] },
              { name: 'Shelf', values: [{ type: 'free' as const, raw: 'Top' }] },
            ],
          }
        : {}),
    }),
  )
}

/** A node of 5,000 rows, each naming ten tags and ten properties of its own, and every row under each of the first fifty. */
function hostile(): SignedBlock[] {
  return ordinary(NODE_BLOCKS_MOST).map(({ block }, n) =>
    signed({
      ...block,
      children: n > 0 && n <= 50 ? Array.from({ length: NODE_BLOCKS_MOST - 1 }, (_, i) => `row-${i + 1}`) : (block.children ?? []),
      tags: Array.from({ length: 10 }, (_, i) => `tag ${n * 10 + i}`),
      properties: Array.from({ length: 10 }, (_, i) => ({ name: `Property ${n * 10 + i}`, values: [{ type: 'free' as const, raw: TEXT }] })),
    }),
  )
}

async function measure(what: string, blocks: SignedBlock[]): Promise<number> {
  const watch = { on: true, last: performance.now(), longest: 0 }
  const turn = (): void => {
    const now = performance.now()
    watch.longest = Math.max(watch.longest, now - watch.last)
    watch.last = now
    if (watch.on) setImmediate(turn)
  }
  setImmediate(turn)
  const start = performance.now()
  const read = await nodeHeadings(copyOf(blocks))
  const headings = performance.now() - start
  watch.on = false
  const before = process.memoryUsage()
  const loading = performance.now()
  const ctx = nodeIndex(read.headings)
  const load = performance.now() - loading
  const after = process.memoryUsage()
  const bytes = (ctx.db.pragma('page_count', { simple: true }) as number) * (ctx.db.pragma('page_size', { simple: true }) as number)
  const opening = performance.now()
  const first = getChildren(ctx, at('walks')).length
  log(
    `${what} (${read.headings.length} headings): read in ${round(headings)} ms, its longest piece ${round(watch.longest)} ms; loaded whole in ${round(load)} ms; ` +
      `${round(bytes / 1e6)} MB of index, ${round((after.rss - before.rss) / 1e6)} MB more in the process; its ${first} first rows in ${round(performance.now() - opening)} ms`,
  )
  ctx.db.close()
  return watch.longest
}

describe.skipIf(!process.env['ALEPH_PERF'])('the index of another person’s node (pnpm test:perf index-read-perf)', () => {
  it('is made in pieces but for its load', async () => {
    await measure('the first index of a run, 41 rows', ordinary(41))
    await measure('41 rows', ordinary(41))
    await measure('1,000 rows', ordinary(1_000))
    expect(await measure('5,000 rows', ordinary(NODE_BLOCKS_MOST))).toBeLessThan(UNIT_LINE_MS)
    await measure('the most the limits take', hostile())
  }, 120_000)

  it('costs a call about the reader’s own rows a look at its arguments', () => {
    const ids = Array.from({ length: 500 }, (_, n) => `0195e4b2-0000-7000-8000-${String(n).padStart(12, '0')}`)
    const calls: Array<[string, unknown]> = [
      ['one id', { id: ids[0] }],
      ['a list of 500 ids', { ids }],
      ['a text of 100,000 characters', { id: ids[0], content: 'remote work, '.repeat(7_700) }],
      ['a paste of 1 MB', { request: { text: `${TEXT}\n`.repeat(12_000) } }],
    ]
    for (const [what, args] of calls) {
      const times = Array.from({ length: 200 }, () => {
        const start = performance.now()
        expect(namesRemoteId(args)).toBe(false)
        return performance.now() - start
      }).sort((a, b) => a - b)
      log(`${what}: ${Math.round((times[100] ?? 0) * 1000)} µs in the middle, ${Math.round((times[198] ?? 0) * 1000)} µs at the 99th`)
    }
  })
})
