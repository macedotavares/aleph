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
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { trashBlock } from '../services/trash.js'
import { settleTrashHeld } from '../services/trash-held.js'
import { deleteForGood } from '../services/trash-view.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { nameALoadGives } from '../org-sync/test-support.js'
import { HOME, MENTION, PERSON, PROJECT, STEP, placementOf } from '../../../test-support/writer-workspace.js'
import { exchange, loadsAsSaved, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { counted } from '../../../test-support/counted.js'
import { differences, documentState, indexState } from './test-support.js'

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

// A link from a row the Trash holds names nothing (#1999). A load settles the
// rows the Trash holds before its pass 5 (`settleTrashHeld`), so it reads no
// link from a row that hangs only under a deleted row, and makes no node for
// a block gone that only such a row links. One computer links a row from
// another and moves the linking row under a deleted row, as the other takes
// the linked row away for good. The take that brings both settles the rows
// the Trash holds before its upkeep makes a node (`applier.ts` settles them
// whenever it writes a list or the trash), so the index makes none either.

/** How `b` takes the row away for good, unaware of the link: the row made first, then the gesture that takes it. */
const DROPPED = {
  'Delete for good': (b: Device) => {
    const id = createBlock(b.ctx, 'A row to go', null, PROJECT, positionAfterLast(b.ctx.db, PROJECT)).block.id
    settled(b)
    return {
      id,
      drop: () => {
        trashBlock(b.ctx, id)
        deleteForGood(b.ctx, [id])
      },
    }
  },
  'the undo of a paste': (b: Device) => {
    const { receipt } = pasteRows(b.ctx, { target: { kind: 'end', parentId: PROJECT }, payload: null, text: '- A row to go' })
    settled(b)
    const id = b.ctx.db.prepare("SELECT id FROM blocks WHERE content = 'A row to go'").pluck().get() as string
    return {
      id,
      drop: () => {
        undoPasteRows(b.ctx, receipt)
      },
    }
  },
} as const

/** Where the deleted row the linking row moves under stands: in the Trash on both already, or deleted on `b` in the same round. */
const DELETED = ['already in the Trash', 'deleted on the other computer'] as const

describe('a row moved under a deleted row on one computer, linking a row the other takes away for good', () => {
  for (const [how, make] of Object.entries(DROPPED)) {
    for (const where of DELETED) {
      for (const writer of ['a', 'b'] as const) {
        it(`${how}, the deleted row ${where}: no node is made for the link, as a load makes none, ${writer} writing the files`, async () => {
          await withDevices(
            (a, b) => {
              const gone = make(b)
              const deleted = createBlock(b.ctx, 'A row to delete', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
              const linking = createBlock(b.ctx, 'A row that will link', null, PROJECT, positionAfterLast(b.ctx.db, PROJECT)).block.id
              settled(b)
              if (where === 'already in the Trash') {
                trashBlock(b.ctx, deleted)
                settled(b)
              }
              exchange([a, b])
              // `a` links the row and moves the linking row under the deleted one. The session settles the rows the
              // Trash holds after each write (`requestOrgSync`), which the devices' context leaves out.
              updateBlock(a.ctx, linking, `A row that links [[id:${gone.id}][the row gone]]`, null)
              movePlacement(a.ctx, placementOf(a.ctx.db, linking, PROJECT), deleted, positionAfterLast(a.ctx.db, deleted))
              settleTrashHeld(a.ctx.db)
              settled(a)
              if (where === 'deleted on the other computer') trashBlock(b.ctx, deleted)
              gone.drop()
              settled(b)
              exchange([a, b])
              same(a, b, 'after')
              for (const d of [a, b]) {
                const label = d === a ? 'a' : 'b'
                expect(node(d, gone.id), label).toEqual({ text: undefined, places: [], trashed: false })
                expect(node(d, linking), label).toEqual({ text: `A row that links [[id:${gone.id}][the row gone]]`, places: [deleted], trashed: true })
                expect(loadsAsSaved(d.ctx.db), label).toEqual([])
              }
            },
            writer === 'a' ? [true, false] : [false, true],
          )
        }, 120_000)
      }
    }
  }
})

// A block the record keeps nothing of, linked before it was made (backlog
// #2074). The translator keeps the names a block's labels read in its
// projection, and reads the rows holding a label again when they change. A
// block with no projection has no names kept, so every row and trail that
// links it is read again (`linkedBy`, document/workspace-reading.ts). Before, the
// translator skipped such a block, and a label that had become the node's name
// stayed in the record as the row's own.

/** A node made later, under an id a row or a trail names first. */
const MADE = 'e2074000-0000-4000-a000-000000000001'
const T0 = Date.UTC(2026, 10, 5, 12)

/** Where `d`'s record reads otherwise than its own index: none when the two are in step. */
const ownApart = (d: Device): string[] => differences(documentState(d.doc.store), indexState(d.ctx.db))

/** The statements `d`'s document runs to read what was just written. */
const pass = (d: Device): number =>
  counted(d.ctx.db, () => {
    d.doc.changed()
    d.doc.settle()
  }).runs

/**
 * A new row's pass and a typed word's, in statements: what each ran before #2074, less the 2 its one read of a block's
 * names saves, and the 1 each pass reads to learn whether the workspace shares a node (`readShared`,
 * db/shared-rows.ts), which a workspace that shares none answers with that one statement.
 */
const NEW_ROW_STATEMENTS = 56
const TYPED_WORD_STATEMENTS = 33

describe('a block the record keeps nothing of, linked before it was made (#2074)', () => {
  it("reads a row's link again once the node it names is made", async () => {
    await withDevices((a) => {
      a.ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`A step for [[id:${MADE}][A node to come]]`, STEP)
      settled(a)
      expect(ownApart(a), 'before the node').toEqual([])
      createBlock(a.ctx, 'A node to come', null, HOME, positionAfterLast(a.ctx.db, HOME), { id: MADE })
      settled(a)
      expect(ownApart(a), 'after the node').toEqual([])
    })
  }, 120_000)

  it("reads a trail's end again once the node it names is made", async () => {
    await withDevices((a) => {
      a.ctx.db
        .prepare('INSERT INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) VALUES (?, ?, ?, NULL, ?, ?)')
        .run(STEP, MADE, 'A node to come', 'Somewhere', T0)
      settled(a)
      expect(ownApart(a), 'before the node').toEqual([])
      createBlock(a.ctx, 'A node to come', null, HOME, positionAfterLast(a.ctx.db, HOME), { id: MADE })
      settled(a)
      expect(ownApart(a), 'after the node').toEqual([])
    })
  }, 120_000)

  // The node the upkeep makes takes the label of the link the files hold
  // first, which is another row's here. The mention that followed the row's old
  // name now holds that name as a label of its own, in the index of the computer
  // that made the node. Its record has to say so too, and the other computer's
  // index with it.
  it("keeps the old name as a mention's own label once the node is made again under another link's label", async () => {
    await withDevices(
      (a, b) => {
        const { receipt } = pasteRows(a.ctx, { target: { kind: 'end', parentId: PROJECT }, payload: null, text: '- A pasted row' })
        settled(a)
        exchange([a, b])
        const pasted = a.ctx.db.prepare("SELECT id FROM blocks WHERE content = 'A pasted row'").pluck().get() as string
        // A mention that follows the row's name, later in the files, and a new row above it whose link has a label of its own.
        updateBlock(b.ctx, MENTION, `Lunch about [[id:${pasted}][A pasted row]]`, null)
        createBlock(b.ctx, `See [[id:${pasted}][the first link]]`, null, STEP, positionAfterLast(b.ctx.db, STEP))
        settled(b)
        undoPasteRows(a.ctx, receipt)
        settled(a)
        exchange([a, b])
        same(a, b, 'after')
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(node(d, pasted), label).toEqual({ text: 'the first link', places: [LIBRARY_BLOCK_ID], trashed: false })
          expect(d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(MENTION), label).toBe(`Lunch about [[id:${pasted}][A pasted row]]`)
          expect(ownApart(d), `${label}'s own`).toEqual([])
          expect(loadsAsSaved(d.ctx.db), label).toEqual([])
        }
      },
      [false, true],
    )
  }, 120_000)

  it('reads a new row and a typed word into the record in no more statements than before', async () => {
    await withDevices((a) => {
      const made = createBlock(a.ctx, 'A new row', null, PROJECT, positionAfterLast(a.ctx.db, PROJECT)).block.id
      const newRow = pass(a)
      a.doc.saved()
      updateBlock(a.ctx, made, 'A new row and a word', null)
      const typed = pass(a)
      a.doc.saved()
      // A count within its line reads 'within', so a failure prints each count that is over.
      expect({
        newRow: newRow <= NEW_ROW_STATEMENTS ? 'within' : newRow,
        typed: typed <= TYPED_WORD_STATEMENTS ? 'within' : typed,
      }).toEqual({ newRow: 'within', typed: 'within' })
      expect(ownApart(a), 'after both').toEqual([])
    })
  }, 120_000)
})
