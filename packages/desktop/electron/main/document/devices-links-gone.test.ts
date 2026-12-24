// A link made on one computer to a row the other takes away for good
// (backlog #1939). The undo of a paste takes the rows it made away for good,
// and on one computer it sends a row that something else mentions to the
// Trash instead (`take-away.ts`). Two computers can't see each other's
// mention before the undo: the merge then holds a text linking a block gone.
// A load of the files makes such a block again, as a node named by the link's
// label, filed in the Library (the load's pass 5, `makeStub`), as Delete for
// good and the kept index's open make it (`compactUnwritten`). The computer
// that writes the files makes it so as it takes the merge (`merge-upkeep.ts`),
// so the index, the files and a load agree. The devices join walk found it
// with `DEVICES_LOAD=1`.

import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { clipPassage } from '../services/clippings.js'
import { pasteRows, undoPasteRows } from '../services/paste-rows.js'
import { positionAfterLast } from '../services/positions.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { nameALoadGives } from '../org-sync/test-support.js'
import { MENTION, PERSON, PROJECT, STEP } from '../../../test-support/writer-workspace.js'
import { exchange, loadsAsSaved, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

/** How `b` links the pasted row: a row's text edited, as the walk's link step writes it, and a clipping's passage. */
const LINKED = {
  "a row's text": (d: Device, pasted: string) => {
    updateBlock(d.ctx, STEP, `Link to [[id:${pasted}][x]] 23`, null)
  },
  'a clipping': (d: Device, pasted: string) => {
    clipPassage(d.ctx, PERSON, `Passage 65 * star [[id:${pasted}][x]]`, '(3 . 0.5)', 'assets/paper-2.pdf')
  },
} as const

/** What `id` is on `d`: its text, where it stands, and whether it is in the trash. */
const node = (d: Device, id: string) => ({
  text: d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id),
  places: d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY rowid').pluck().all(id),
  trashed: d.ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined,
})

describe('a link made on one computer to a row the other takes away for good', () => {
  for (const [how, link] of Object.entries(LINKED)) {
    for (const writer of ['a', 'b'] as const) {
      it(`${how} keeps its link to a node the Library files under the link's label, and the files hold it, ${writer} writing them`, async () => {
        await withDevices(
          (a, b) => {
            const { receipt } = pasteRows(a.ctx, { target: { kind: 'end', parentId: PROJECT }, payload: null, text: '- A pasted row' })
            settled(a)
            exchange([a, b])
            const pasted = a.ctx.db.prepare("SELECT id FROM blocks WHERE content = 'A pasted row'").pluck().get() as string
            link(b, pasted)
            settled(b)
            undoPasteRows(a.ctx, receipt)
            settled(a)
            exchange([a, b])
            same(a, b, 'after')
            for (const d of [a, b]) {
              expect(node(d, pasted), d === a ? 'a' : 'b').toEqual({ text: 'x', places: [LIBRARY_BLOCK_ID], trashed: false })
              expect(loadsAsSaved(d.ctx.db), d === a ? 'a' : 'b').toEqual([])
            }
          },
          writer === 'a' ? [true, false] : [false, true],
        )
      }, 120_000)
    }
  }
})

// Two links to the row with two labels (#1971): the node takes the label of
// the first link in the files' order, as a load reads them. A row made after
// the files were read stands first in them and last in the index's rows, so
// the order the index made its rows in names it otherwise.
describe('two links with two labels to a row the other computer takes away for good', () => {
  for (const writer of ['a', 'b'] as const) {
    it(`names the node after the link the files hold first, as a load does, ${writer} writing them`, async () => {
      await withDevices(
        (a, b) => {
          const { receipt } = pasteRows(a.ctx, { target: { kind: 'end', parentId: PROJECT }, payload: null, text: '- A pasted row' })
          settled(a)
          exchange([a, b])
          const pasted = a.ctx.db.prepare("SELECT id FROM blocks WHERE content = 'A pasted row'").pluck().get() as string
          // An older row, later in the files, and a new one, under the project above it.
          updateBlock(b.ctx, MENTION, `Lunch with [[id:${PERSON}][Ana]] about [[id:${pasted}][a later link]]`, null)
          createBlock(b.ctx, `See [[id:${pasted}][the first link]]`, null, STEP, positionAfterLast(b.ctx.db, STEP))
          settled(b)
          undoPasteRows(a.ctx, receipt)
          settled(a)
          exchange([a, b])
          same(a, b, 'after')
          for (const d of [a, b]) {
            expect(node(d, pasted), d === a ? 'a' : 'b').toEqual({ text: 'the first link', places: [LIBRARY_BLOCK_ID], trashed: false })
            expect(loadsAsSaved(d.ctx.db), d === a ? 'a' : 'b').toEqual([])
            // The save writes the node's heading, which a load then reads: without it, a load names it so too.
            expect(nameALoadGives(renderWorkspace(d.ctx.db).text, pasted), d === a ? 'a' : 'b').toBe('the first link')
          }
        },
        writer === 'a' ? [true, false] : [false, true],
      )
    }, 120_000)
  }
})
