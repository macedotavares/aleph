// A block one computer takes from another's log without its place (backlog #2100, docs/plans/waiting-for-a-place.md):
// its record came and the list that places it comes later, or it left one list before the list it moved to came. It
// waits in the index through a restart, a stop and a rebuild, with what stands under it, and no computer sends its
// removal; the computer that writes the files files it in the Library until its place comes (#1875). What a
// computer's own gesture leaves with no place still goes at its open (#2016). The open itself, with its files:
// `../open-waiting-place.test.ts`; two sessions: `../open-waiting-place-session.test.ts`.

import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { movePlacement } from '../services/placement-edits.js'
import { compactUnwritten } from '../org-sync/compact.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { leftOut } from '../org-file-state.js'
import { unwrittenBeside } from '../workspace-trash.js'
import { DocumentTriggers } from './triggers.js'
import type { DocumentRecord } from './folder.js'
import { dropsAtThisOpen, readUnplaced } from './unplaced.js'
import { exchange, rebuiltFrom, reopened, same, savedTexts, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { download, evict } from '../../../test-support/icloud-placeholders.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { VALUE_GESTURES } from '../../../test-support/values-left.js'
import { DIRECTOR, PERSON, PROJECT, STEP, WRITE } from '../../../test-support/writer-workspace.js'

const places = (d: Device, id: string) => d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]
const holds = (d: Device, id: string) => d.ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const bucket = (d: Device, id: string) => bucketOf(id, d.doc.store.n)

/** A row under `parent` whose record lies in another bucket than `parent`'s list: the two travel apart. */
function rowApart(d: Device, text: string, parent: string = HOME_BLOCK_ID): string {
  for (let tries = 0; tries < 20; tries++) {
    const id = createBlock(d.ctx, text, null, parent, positionAfterLast(d.ctx.db, parent)).block.id
    if (bucket(d, id) !== bucket(d, parent)) return id
  }
  throw new Error('no row landed in a bucket of its own')
}

/** `a`'s newest log written again without the records of `held`'s bucket: half of what it wrote. Returns the bringing of the rest. */
function halfOnly(a: Device, held: string): () => void {
  const log = present(a.doc.folder.logs().at(-1))
  const read = a.doc.folder.readLog(log.path)
  const back: DocumentRecord[] = read.records.filter(([b]) => b === bucket(a, held))
  expect(back.length).toBeGreaterThan(0)
  a.doc.folder.removeLog(log.path)
  a.doc.folder.append(
    read.records.filter(([b]) => b !== bucket(a, held)),
    a.clock.now,
    hostTimeZone(),
    read.seed,
  )
  return () => {
    a.doc.folder.append(back, a.clock.now, hostTimeZone(), null)
  }
}

/** `d` quits and opens again on its kept index: the open drops what its files leave out, as `settleKept` does, the document's triggers installed first (#114). */
function restarted(d: Device): void {
  const saved = renderWorkspace(d.ctx.db)
  const unwritten = unwrittenBeside(d.ctx.db, leftOut(d.ctx.db, saved.written), renderTrash(d.ctx.db, saved.written))
  reopened(d, () => {
    new DocumentTriggers(d.ctx.db).install()
    compactUnwritten(d.ctx.db, dropsAtThisOpen(d.ctx.db, present(d.dir), unwritten), d.clock.now)
  })
  d.doc.changed()
  settled(d)
}

describe('a block taken from another computer without its place', () => {
  it('waits through a restart of a computer that doesn’t write the files, and takes its place when the rest comes', async () => {
    await withDevices(
      (a, b) => {
        const row = rowApart(a, 'Buy oat milk')
        settled(a)
        const theRest = halfOnly(a, HOME_BLOCK_ID)
        b.doc.take()
        settled(b)
        expect([holds(b, row), places(b, row)]).toEqual([true, []])
        expect(readUnplaced(b.doc.store)).toEqual([row])
        restarted(b)
        exchange([a, b])
        expect([holds(a, row), holds(b, row)]).toEqual([true, true])
        theRest()
        exchange([a, b])
        expect([places(a, row), places(b, row)]).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID]])
        expect(readUnplaced(b.doc.store)).toEqual([])
      },
      [true, false],
    )
  })

  it('keeps what stands under it: a row moved with a row below, the list it joined coming later', async () => {
    await withDevices(
      (a, b) => {
        const row = rowApart(a, 'Call the plumber', PROJECT)
        const under = createBlock(a.ctx, 'Ask for a quote', null, row, positionAfterLast(a.ctx.db, row)).block.id
        settled(a)
        exchange([a, b])
        a.clock.now += 60_000
        movePlacement(
          a.ctx,
          a.ctx.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(row) as string,
          WRITE,
          positionAfterLast(a.ctx.db, WRITE),
        )
        settled(a)
        const theRest = halfOnly(a, WRITE)
        b.doc.take()
        settled(b)
        expect([places(b, row), places(b, under)]).toEqual([[], [row]])
        restarted(b)
        exchange([a, b])
        expect([holds(a, row), holds(a, under), holds(b, row), holds(b, under)]).toEqual([true, true, true, true])
        theRest()
        exchange([a, b])
        expect([places(b, row), places(b, under), places(a, row)]).toEqual([[WRITE], [row], [WRITE]])
      },
      [true, false],
    )
  })

  it('is filed in the Library once the computer takes the role, and leaves it when its place comes', async () => {
    await withDevices(
      (a, b) => {
        const row = rowApart(a, 'Return the library books')
        settled(a)
        const theRest = halfOnly(a, HOME_BLOCK_ID)
        b.doc.take()
        settled(b)
        restarted(b)
        b.role.writes = true
        a.role.writes = false
        expect(b.doc.settleOwed()).toBe(true)
        settled(b)
        expect(places(b, row)).toEqual([LIBRARY_BLOCK_ID])
        // Filed here, it has its place: it waits no more, so no rebuild reads it as waiting.
        expect(readUnplaced(b.doc.store)).toEqual([])
        theRest()
        exchange([a, b])
        expect([places(a, row), places(b, row)]).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID]])
      },
      [true, false],
    )
  })

  it('waits on the computer that writes the files when it stops between the take and its upkeep, and is filed at its next take', async () => {
    await withDevices(
      (a, b) => {
        const row = rowApart(a, 'Buy oat milk')
        settled(a)
        const theRest = halfOnly(a, HOME_BLOCK_ID)
        Reflect.set(b.doc, 'upkeep', () => {
          throw new Error('stopped here')
        })
        expect(() => b.doc.take()).toThrow('stopped here')
        Reflect.deleteProperty(b.doc, 'upkeep')
        expect([holds(b, row), places(b, row)]).toEqual([true, []])
        restarted(b)
        expect(holds(b, row)).toBe(true)
        b.doc.take()
        settled(b)
        expect(places(b, row)).toEqual([LIBRARY_BLOCK_ID])
        expect(readUnplaced(b.doc.store)).toEqual([])
        theRest()
        exchange([a, b])
        expect([places(a, row), places(b, row)]).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID]])
      },
      [false, true],
    )
  })

  for (const writes of [false, true]) {
    it(`loses nothing to a quit in the middle of a take landing in steps (${writes ? 'the computer that writes the files' : 'one that doesn’t'})`, async () => {
      await withDevices(
        (a, b) => {
          const rows = ['Buy oat milk', 'Call the plumber', 'Return the library books'].map((text) => rowApart(a, text))
          settled(a)
          expect(importAsJob(b)).toBe(true)
          expect(b.doc.beginTakeApply()).toBe(true)
          // The records land before the lists: every row is in the index with no place.
          while (!rows.every((id) => holds(b, id))) expect(b.doc.takeStep(1, 0).done).toBe(false)
          expect(rows.map((id) => places(b, id).length)).toEqual([0, 0, 0])
          restarted(b)
          expect(rows.map((id) => holds(b, id))).toEqual([true, true, true])
          expect(b.doc.beginTakeApply()).toBe(true)
          while (!b.doc.takeStep(1, 0).done);
          settled(b)
          exchange([a, b])
          for (const d of [a, b]) expect(rows.map((id) => places(d, id))).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID], [HOME_BLOCK_ID]])
        },
        [true, writes],
      )
    })
  }

  for (const writes of [false, true]) {
    it(`waits when the log of the day after comes before the end of the one freed, and takes its place once that is back (#2099, ${writes ? 'the computer that writes the files' : 'one that doesn’t'})`, async () => {
      await withDevices(
        (a, b) => {
          const early = rowApart(a, 'Buy oat milk')
          settled(a)
          exchange([a, b])
          // The end of the log, which the other computer has not read as the service frees it.
          const end = rowApart(a, 'Call the plumber')
          settled(a)
          const log = present(a.doc.folder.logs().at(-1)).path
          evict(log, 'Nextcloud')
          const late = rowApart(a, 'Return the library books')
          settled(a)
          expect(existsSync(log), 'a log made beside its placeholder').toBe(false)
          b.doc.take()
          settled(b)
          const waits = writes ? [LIBRARY_BLOCK_ID] : []
          expect([holds(b, end), holds(b, late), places(b, late)]).toEqual([false, true, waits])
          restarted(b)
          exchange([a, b])
          restarted(a)
          exchange([a, b])
          const rows = [early, end, late]
          expect(
            rows.map((id) => holds(a, id)),
            'nothing deleted on the first',
          ).toEqual([true, true, true])
          expect([holds(b, early), holds(b, late), places(b, late)]).toEqual([true, true, waits])
          download(log)
          exchange([a, b])
          for (const d of [a, b]) expect(rows.map((id) => places(d, id))).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID], [HOME_BLOCK_ID]])
          expect(readUnplaced(b.doc.store)).toEqual([])
          same(a, b, 'once the log is back')
        },
        [!writes, writes],
      )
    })
  }

  it('keeps its record through a rebuild that reads the index as the side ahead', async () => {
    await withDevices(
      (a, b) => {
        const row = rowApart(a, 'Buy oat milk')
        settled(a)
        halfOnly(a, HOME_BLOCK_ID)
        b.doc.take()
        settled(b)
        rebuiltFrom(b, savedTexts(b))
        exchange([a, b])
        expect([holds(a, row), places(a, row)]).toEqual([true, [HOME_BLOCK_ID]])
      },
      [true, false],
    )
  })

  it('goes when the computer whose gesture left it with no place opens again: a value typed, then taken out by an undo', async () => {
    await withDevices(
      (a, b) => {
        const gesture = present(VALUE_GESTURES.find((g) => g.what.includes('undo')))
        const node = gesture.run(a.ctx, { row: STEP, field: DIRECTOR, picked: PERSON })
        settled(a)
        exchange([a, b])
        expect([holds(b, node), places(b, node)]).toEqual([true, []])
        // The computer that took it can't tell it from a row whose place is on its way: it waits there.
        restarted(b)
        expect(holds(b, node)).toBe(true)
        // The computer that made it drops it at its open, and the removal reaches the other (#2016).
        restarted(a)
        exchange([a, b])
        expect([holds(a, node), holds(b, node)]).toEqual([false, false])
        expect(readUnplaced(b.doc.store)).toEqual([])
      },
      [true, false],
    )
  })
})
