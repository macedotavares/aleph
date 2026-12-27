// Publishing's longest holds against the plan's line (docs/plans/n4-publish.md,
// step 18): a node of 1,000 rows and one of 10,000, read for the Publish dialog,
// published, one row changed and its changes read and published, then read for
// the Unpublish dialog and unpublished, against the scratch instance. No call
// holds the main process for 50 ms or more, because every pass over rows and
// every growing write of published.db runs in units of 20 ms (`units.ts`). A
// hold is the longest gap between two turns of the event loop, during the call
// and for 3 seconds after it, while the keeper reads the node again.
//
// On demand, with the perf suite: ALEPH_PERF=1 (pnpm test:perf publish-perf),
// on the Mac, never while EA15's measuring lock is held. Each call's total and
// longest hold are logged. `ALEPH_PERF_PUBLISH_SIZES` takes other sizes. Every
// identity, handle and text is invented.

import { rmSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withWorkspace } from '../../../test-support/reading-list.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { personOf, setUp, sharedWorld } from '../identity/test-support.js'
import { updateBlock } from '../services/block-edits.js'
import { readNode } from './plan.js'
import { PublishedService } from './service.js'

const LINE_MS = 50
const WINDOW = 7
/** How long after a call its holds still count: the keeper waits 2 seconds after a write, then reads. */
const AFTER_MS = 3000
const SIZES = (process.env['ALEPH_PERF_PUBLISH_SIZES'] ?? '1000,10000').split(',').map(Number)
const STAMP = '[2026-12-20 Sun 10:00]'
const idOf = (group: number, n: number): string => `be${String(group).padStart(6, '0')}-0000-4000-a000-${String(n).padStart(12, '0')}`
const ROOT = idOf(0, 1)
/** The first entry of the first shelf, the row a test changes. */
const FIRST_ENTRY = idOf(2, 2)

/** A workspace whose node `ROOT` holds `size` rows in all, itself included: shelves of 39 entries each. */
function catalogue(size: number): string {
  const head = (level: number, text: string, id: string): string =>
    `${'*'.repeat(level)} ${text}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
  let org =
    head(1, 'Root', '00000000-0000-0000-0000-000000000001') + head(2, 'Home', '00000000-0000-0000-0000-000000000008') + head(3, 'Invented catalogue', ROOT)
  let made = 1
  for (let shelf = 1; made < size; shelf++) {
    org += head(4, `Shelf ${shelf} of the invented catalogue`, idOf(1, shelf))
    made++
    for (let entry = 1; entry <= 39 && made < size; entry++) {
      org += head(5, `Entry ${shelf}.${entry}: a lantern by the orchard wall, with a second clause to give it an ordinary length`, idOf(2, made))
      made++
    }
  }
  return org
}

interface Timed<T> {
  answer: T
  /** From the call to its answer, in ms. */
  total: number
  /** The longest gap between two turns of the event loop, in ms. */
  longest: number
}

/** Runs `job`, timing it and the longest the event loop went without a turn while it ran and for `AFTER_MS` after. */
async function timed<T>(job: () => Promise<T>): Promise<Timed<T>> {
  const watch = { on: true, last: performance.now(), longest: 0 }
  const turn = (): void => {
    const now = performance.now()
    watch.longest = Math.max(watch.longest, now - watch.last)
    watch.last = now
    if (watch.on) setImmediate(turn)
  }
  setImmediate(turn)
  const start = performance.now()
  const answer = await job()
  const total = performance.now() - start
  await new Promise((resolve) => setTimeout(resolve, AFTER_MS))
  watch.on = false
  return { answer, total, longest: watch.longest }
}

describe.skipIf(!process.env['ALEPH_PERF'])('publishing holds the main process under 50 ms (pnpm test:perf publish-perf)', () => {
  let instance: ScratchInstance
  const roots: string[] = []

  beforeAll(async () => {
    instance = await startScratchInstance({ registration: 'open' })
  }, 60_000)

  afterAll(async () => {
    await instance.stop()
    for (const root of roots) rmSync(root, { recursive: true, force: true })
  })

  it.each(SIZES)(
    'a node of %i rows: read, published, changed, published again and unpublished, each call under the line',
    async (size) => {
      const computer = sharedWorld(roots, Date.now).computer('ana-desk')
      await setUp(computer)
      await withWorkspace(catalogue(size), async (ctx) => {
        const service = new PublishedService({
          dir: computer.dir,
          getCtx: () => ctx,
          identity: computer.service,
          fetch: (input, init) => fetch(input, init),
          env: { ALEPH_INSTANCE: instance.domain },
          clock: Date.now,
          onChangeSet: () => () => {},
          asWindow: (_id, write) => write(),
        })
        const holds: Array<[string, number, number]> = []
        const call = async <T extends { ok: boolean }>(label: string, job: () => Promise<T>): Promise<T> => {
          const { answer, total, longest } = await timed(job)
          expect(answer.ok, label).toBe(true)
          holds.push([label, Math.round(total), Math.round(longest * 10) / 10])
          return answer
        }
        try {
          expect((await service.look(instance.domain)).ok).toBe(true)
          expect((await service.claim(instance.domain, `ana-${size}`)).ok).toBe(true)
          const author = personOf(computer)
          await call('the Publish dialog’s read', () =>
            readNode(() => ctx, ROOT, { author, isPublished: () => false, publishedAt: Date.now(), touched: () => false }),
          )
          await service.plan(ROOT)
          const sent = await call('Publish', () => service.send(ROOT, WINDOW))
          expect(sent.ok && sent.value.sent).toBe(size)
          updateBlock(ctx, FIRST_ENTRY, 'Entry 1.1: a lantern by the orchard wall, edited once', null, { at: Date.now() + 60_000 })
          await new Promise((resolve) => setTimeout(resolve, AFTER_MS))
          await call('the Publish changes dialog', () => service.plan(ROOT))
          const changed = await call('Publish changes', () => service.send(ROOT, WINDOW))
          expect(changed.ok && changed.value.sent).toBe(1)
          await call('the Unpublish dialog', () => service.unpublishPlan(ROOT))
          const removed = await call('Unpublish', () => service.unpublish(ROOT, WINDOW))
          expect(removed.ok && removed.value.removed).toBe(size)
        } finally {
          await service.stop()
        }
        console.log(`publishing ${size} rows: call, total ms, longest hold ms\n` + holds.map((h) => h.join(', ')).join('\n'))
        for (const [label, , longest] of holds) expect(longest, label).toBeLessThan(LINE_MS)
      })
    },
    300_000,
  )
})
