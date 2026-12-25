// A value's node its field stops holding, across two computers (backlog
// #2016). A node the files write nowhere, once its field lets it go, stays in
// the index for the session's undo, and in the shared record with it. The
// next open drops it from both (`values-left.test.ts`). A rebuild builds a
// fresh index, which no trigger watched: it names for the record what the
// index before it left out of the files (`droppedBy`, `nameDropped`), as the
// session's rebuilds do. Before, the record kept such a node, in no file, no
// trash and no index, and every computer's record with it.
//
// Each case does one gesture (`test-support/values-left.ts`) on `a`, which
// writes the files, and `b` takes it. Then `a` builds its index again from
// the files it saved, and `b` takes what that changed of the record.

import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { leftOut } from '../org-file-state.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { droppedBy } from '../local-state.js'
import { unwrittenBeside } from '../workspace-trash.js'
import { documentState } from './test-support.js'
import { nameDropped } from './triggers.js'
import { exchange, reopened, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { VALUE_GESTURES } from '../../../test-support/values-left.js'
import { DIRECTOR, PERSON, STEP } from '../../../test-support/writer-workspace.js'

let builds = 0

/**
 * `d`'s index built again from the files it saved, as a rebuild builds it:
 * what that save found the files leave out (`org_unwritten`, worked out here
 * as a whole save works it out) is named for the record once the document
 * reads the new index (`takeIndex`).
 */
function rebuilt(d: Device, { named = true }: { named?: boolean } = {}): void {
  const old = d.ctx.db
  const saved = renderWorkspace(old)
  const trash = renderTrash(old, saved.written)
  const was = {
    unwritten: unwrittenBeside(old, leftOut(old, saved.written), trash),
    placements: old.prepare('SELECT id, block_id, parent_id FROM placements').all() as Array<{ id: string; block_id: string; parent_id: string | null }>,
  }
  const db = openDatabase(join(present(d.dir), `rebuilt-${String(builds++)}`))
  loadWorkspace(db, saved.text, { zone: hostTimeZone(), trash: trash.text })
  d.doc.flush()
  d.ctx = { ...d.ctx, db }
  d.doc.reopened(db)
  if (named) nameDropped(db, droppedBy(db, was))
  old.close()
  settled(d)
}

/** The blocks `d`'s record keeps that its index holds no row of. */
function recordsOnly(d: Device): string[] {
  const held = new Set(d.ctx.db.prepare('SELECT id FROM blocks').pluck().all() as string[])
  return Object.keys(documentState(d.doc.store).blocks).filter((id) => !held.has(id))
}

const holds = (d: Device, id: string) => d.ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined

describe("a value's node its field stops holding, across two computers (#2016)", () => {
  for (const { what, trashed, run } of VALUE_GESTURES) {
    it(`${what}: a rebuild leaves no record of it that the index lacks, on either computer`, async () => {
      await withDevices(
        (a, b) => {
          const node = run(a.ctx, { row: STEP, field: DIRECTOR, picked: PERSON })
          settled(a)
          exchange([a, b])
          same(a, b, 'after the gesture')
          rebuilt(a)
          exchange([a, b])
          for (const d of [a, b]) {
            const label = d === a ? 'a' : 'b'
            expect(recordsOnly(d), label).toEqual([])
            expect(holds(d, node), `${label}: the node`).toBe(trashed)
          }
        },
        [true, false],
      )
    }, 120_000)
  }
})

// The records an older build left: a rebuild that named nothing kept them in
// the record alone, and nothing names them since, so the record keeps them
// through every open. Whether they go for good, go to the Trash for the user
// to look at, or stay is the user's decision (#2016): until it is made, the
// next open leaves them as they are.
describe('a record an older build left in no file, no trash and no index (#2016)', () => {
  /** A node left so on `a`: a value left empty, then a rebuild that names nothing, as before #2016. */
  const leftByAnOlderBuild = (a: Device): string => {
    const node = present(VALUE_GESTURES[0]).run(a.ctx, { row: STEP, field: DIRECTOR, picked: PERSON })
    settled(a)
    rebuilt(a, { named: false })
    return node
  }

  it('is in the record alone once a rebuild named nothing', async () => {
    await withDevices((a) => {
      const node = leftByAnOlderBuild(a)
      expect(recordsOnly(a)).toEqual([node])
    })
  }, 120_000)

  it.fails(
    'is gone from the record, or back in the index, after the next open',
    async () => {
      await withDevices((a) => {
        leftByAnOlderBuild(a)
        reopened(a)
        settled(a)
        expect(recordsOnly(a)).toEqual([])
      })
    },
    120_000,
  )
})
