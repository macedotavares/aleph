// Rows on the clipboard (docs/plans/rows-on-the-clipboard.md): what a copy
// writes, and what a paste, a cut's paste, Paste as Clones and Duplicate
// make of it. Each case drives the services the IPC calls.

import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_WORKSPACE_SETTINGS, FAVORITES_BLOCK_ID, formatOrgLink, linkPieces, numbersFor, present, TEMPLATE_KIND, type CopyRowsRequest, type PasteTarget, type RowsClipboardPayload } from '@aleph/shared'
import { writeSettingsToIndex } from '../workspace-settings.js'
import type { SharedRoom } from '../db/shared-rows.js'
import { takenOutIdOf } from '../sharing/kept-copy-id.js'
import { moveHomeToShared } from './shared-home.js'
import { theirsTrash } from './theirs-trash.js'
import { asSharing } from './shared-guard.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { deleteRendering } from './delete-rendering.js'
import { duplicateRows, pasteRows, redoPasteRows, undoPasteRows } from './paste-rows.js'
import { copyRows } from './rows-clipboard.js'
import { addTag } from './tag-edits.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { ensureTagContainer, findOrCreateTagBlock } from './tag-blocks.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { trashBlock } from './trash.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { setTagTask } from './tag-tasks.js'
import { getBlockView, setBlockView } from './views.js'
import { setTaskState } from './task-state.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
const HOME = '00000000-0000-0000-0000-000000000008'
const MEETING = 'cb000000-0000-4000-a000-000000000001'
const BUDGET = 'cb000000-0000-4000-a000-000000000002'
const JOSE = 'cb000000-0000-4000-a000-000000000003'
const ANDRE = 'cb000000-0000-4000-a000-000000000004'
const PLANS = 'cb000000-0000-4000-a000-000000000005'
const FIRST = 'cb000000-0000-4000-a000-000000000006'
const CALL = 'cb000000-0000-4000-a000-000000000007'
const EMPTY = 'cb000000-0000-4000-a000-000000000008'
const YEAR = 'cb000000-0000-4000-a000-000000000009'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Meeting holds a plain row, José (tagged, so the Library files him) and
// Bruno as an @-mention's clone. Bruno lives in Home. Plans is where rows
// get pasted.
const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Meeting
${drawer(MEETING)}**** Agreed on budget
${drawer(BUDGET)}**** José  :pessoa:
${drawer(JOSE)}**** [[ref:${ANDRE}][Bruno]]
*** Bruno
${drawer(ANDRE)}*** Plans
${drawer(PLANS)}**** first
${drawer(FIRST)}*** Call Ana about [[id:${JOSE}][José]]  :task:
${drawer(CALL)}***
${drawer(EMPTY)}** Library
${drawer(LIBRARY)}** Calendar
${drawer(CALENDAR)}*** 2026
${drawer(YEAR)}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-paste-rows-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {}, workspace: 'test' })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const placementUnder = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) as
    | string
    | undefined

/** A parent's live rows, as [block id, content], in order. */
const rowsUnder = (ctx: Ctx, parentId: string) =>
  ctx.db
    .prepare(
      `SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id
        WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position`,
    )
    .raw()
    .all(parentId) as Array<[string, string]>

const contents = (ctx: Ctx, parentId: string) => rowsUnder(ctx, parentId).map(r => r[1])

function copy(ctx: Ctx, request: CopyRowsRequest): string {
  return JSON.stringify(copyRows(ctx, request).payload)
}

function paste(ctx: Ctx, payload: string | null, target: PasteTarget, text = '', asClones = false) {
  return pasteRows(ctx, { target, payload, text, asClones })
}

const endOfPlans: PasteTarget = { kind: 'end', parentId: PLANS }

describe('a copy', () => {
  it('writes a row in full, and what lives elsewhere as placement lines', () => {
    withCtx(ctx => {
      const copied = copyRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, MEETING, HOME)), blockId: MEETING }], mode: 'copy' })
      const org = copied.payload.org
      expect(org).toContain(`* Meeting\n:PROPERTIES:\n:ID: ${MEETING}\n`)
      expect(org).toContain(`** Agreed on budget\n:PROPERTIES:\n:ID: ${BUDGET}\n`)
      expect(org).toContain(`** [[id:${JOSE}][José]]\n`)
      expect(org).toContain(`** [[ref:${ANDRE}][Bruno]]\n`)
      expect(copied.plain).toBe(`* Meeting\n** Agreed on budget\n** [[id:${JOSE}][José]]\n** [[ref:${ANDRE}][Bruno]]\n`)
      expect(copied.html).toContain('<li>Meeting<ul><li>Agreed on budget</li><li>José</li><li>Bruno</li></ul></li>')
      expect(copied.payload.placements).toHaveLength(4)
      expect(copied.payload.placements[0]).toBe(placementUnder(ctx, MEETING, HOME))
      expect(copied.payload.workspace).toBe('test')
      expect(copied.count).toBe(1)
    })
  })

  it('writes a web link into the HTML as a link, and into the text as Org writes it', () => {
    withCtx(ctx => {
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('*Agreed* on [[https://x.com/?a\\[0\\]=1][the <budget>]]', BUDGET)
      const copied = copyRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, BUDGET, MEETING)), blockId: BUDGET }], mode: 'copy' })
      expect(copied.html).toContain('<li>Agreed on <a href="https://x.com/?a[0]=1">the &lt;budget&gt;</a></li>')
      expect(copied.plain).toBe('* *Agreed* on [[https://x.com/?a\\[0\\]=1][the <budget>]]\n')
    })
  })

  it('writes a row that shows as a clone as its placement line', () => {
    withCtx(ctx => {
      const copied = copyRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, ANDRE, MEETING)), blockId: ANDRE }], mode: 'copy' })
      expect(copied.payload.org).toBe(`* [[ref:${ANDRE}][Bruno]]\n`)
      expect(present(copied.payload.rows[0]).clone).toBe(true)
    })
  })

  it('takes no calendar year, no anchor, and no tag', () => {
    withCtx(ctx => {
      const tag = ctx.db.prepare("SELECT id FROM blocks WHERE content = 'pessoa'").pluck().get() as string
      const copied = copyRows(ctx, {
        rows: [
          { placementId: present(placementUnder(ctx, YEAR, CALENDAR)), blockId: YEAR },
          { placementId: present(placementUnder(ctx, HOME, ROOT)), blockId: HOME },
          { placementId: null, blockId: tag, listed: true },
        ],
        mode: 'copy',
      })
      expect(copied.count).toBe(0)
    })
  })
})

describe('a paste of copied rows', () => {
  it('makes copies, and keeps what they hold that lives elsewhere the same node', () => {
    withCtx(ctx => {
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, MEETING, HOME)), blockId: MEETING }], mode: 'copy' })
      const pasted = paste(ctx, payload, endOfPlans)
      expect(contents(ctx, PLANS)).toEqual(['first', 'Meeting'])
      const copyId = present(pasted.rows[0]).blockId
      expect(copyId).not.toBe(MEETING)
      const inside = rowsUnder(ctx, copyId)
      expect(inside.map(r => r[1])).toEqual(['Agreed on budget', 'José', 'Bruno'])
      expect(present(inside[0])[0]).not.toBe(BUDGET)
      expect(present(inside[1])[0]).toBe(JOSE)
      expect(present(inside[2])[0]).toBe(ANDRE)
      // The original is untouched.
      expect(contents(ctx, MEETING)).toEqual(['Agreed on budget', 'José', 'Bruno'])
      expect(pasted.headingPlacements).toHaveLength(4)
      expect(pasted.headingPlacements[0]).toBe(present(pasted.rows[0]).placementId)
    })
  })

  it('carries tags, and a tagged copy gets its own Library entry', () => {
    withCtx(ctx => {
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, CALL, HOME)), blockId: CALL }], mode: 'copy' })
      const pasted = paste(ctx, payload, endOfPlans)
      const copyId = present(pasted.rows[0]).blockId
      expect(ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(copyId)).toEqual(['task'])
      expect(placementUnder(ctx, copyId, LIBRARY)).toBeDefined()
      // Its mention still names José.
      expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(copyId)).toBe(
        `Call Ana about [[id:${JOSE}][José]]`,
      )
    })
  })

  it('places a clone row as a clone, and refuses one under a parent that holds the node', () => {
    withCtx(ctx => {
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, ANDRE, MEETING)), blockId: ANDRE }], mode: 'copy' })
      paste(ctx, payload, endOfPlans)
      expect(placementUnder(ctx, ANDRE, PLANS)).toBeDefined()
      const again = paste(ctx, payload, endOfPlans)
      expect(again.refused).toBe(1)
      expect(again.rows).toEqual([])
      expect(contents(ctx, PLANS)).toEqual(['first', 'Bruno'])
    })
  })

  it('lands after a row, before it, or in place of an empty one', () => {
    withCtx(ctx => {
      const text = 'one\n  two'
      paste(ctx, null, { kind: 'after', placementId: present(placementUnder(ctx, FIRST, PLANS)) }, text)
      expect(contents(ctx, PLANS)).toEqual(['first', 'one'])
      paste(ctx, null, { kind: 'before', placementId: present(placementUnder(ctx, FIRST, PLANS)) }, 'zero\n  half')
      expect(contents(ctx, PLANS)).toEqual(['zero', 'first', 'one'])
      const pasted = paste(ctx, null, { kind: 'replace', placementId: present(placementUnder(ctx, EMPTY, HOME)) }, 'filled\n  in')
      expect(pasted.receipt.replaced).toBe(EMPTY)
      expect(contents(ctx, HOME)).toContain('filled')
      expect(contents(ctx, HOME)).not.toContain('')
    })
  })

  it('keeps the empty row it was aimed at when every row it brings is refused, and names nothing to undo', () => {
    withCtx(ctx => {
      // Bruno is under Home already, so his clone row can't land there.
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, ANDRE, MEETING)), blockId: ANDRE }], mode: 'copy' })
      const target = present(placementUnder(ctx, EMPTY, HOME))
      const pasted = paste(ctx, payload, { kind: 'replace', placementId: target })
      expect([pasted.refused, pasted.rows]).toEqual([1, []])
      expect(pasted.receipt).toMatchObject({ restored: [], placed: [], created: [], tagBlocks: [], replaced: null })
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(target)).toBe(HOME)
      expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(EMPTY)).toBeDefined()
    })
  })

  it('refuses the Library, a calendar year, and a tag\'s Fields, writing nothing', () => {
    withCtx(ctx => {
      const before = ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()
      expect(() => paste(ctx, null, { kind: 'end', parentId: LIBRARY }, 'a\n  b')).toThrow(/The Library files itself/)
      expect(() => paste(ctx, null, { kind: 'end', parentId: YEAR }, 'a\n  b')).toThrow(/rows cannot be pasted into a calendar year or month/)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBe(before)
    })
  })
})

describe('a paste of text from outside', () => {
  it('reads Org: an ID the index holds is a copy, one it lacks is kept', () => {
    withCtx(ctx => {
      const foreign = 'ff000000-0000-4000-a000-000000000001'
      const text = `* Kept\n${drawer(foreign)}* Copied\n${drawer(BUDGET)}`
      paste(ctx, null, endOfPlans, text)
      const rows = rowsUnder(ctx, PLANS)
      expect(rows.map(r => r[1])).toEqual(['first', 'Kept', 'Copied'])
      expect(present(rows[1])[0]).toBe(foreign)
      expect(present(rows[2])[0]).not.toBe(BUDGET)
    })
  })

  it('turns a link to a node this workspace lacks into its label', () => {
    withCtx(ctx => {
      paste(ctx, null, endOfPlans, '* see [[id:ff000000-0000-4000-a000-0000000000ff][Ghost]] now\n* and [[id:' + JOSE + '][José]]\n')
      expect(contents(ctx, PLANS)).toEqual(['first', 'see Ghost now', `and [[id:${JOSE}][José]]`])
    })
  })

  // Backlog #2436: the words say that someone else keeps the node, and no load makes a node for it.
  it('keeps a link to a node someone else keeps private, and turns one to a node in the Trash under the same words into text', () => {
    withCtx(ctx => {
      const theirs = formatOrgLink('ff000000-0000-4000-a000-0000000000ff', 'private node')
      updateBlock(ctx, FIRST, 'private node', null)
      trashBlock(ctx, FIRST)
      paste(ctx, null, endOfPlans, `* see ${theirs} now\n* and ${formatOrgLink(FIRST, 'private node')}\n`)
      expect(contents(ctx, PLANS)).toEqual([`see ${theirs} now`, 'and private node'])
    })
  })

  // Backlog #1850: the label becomes text that reads as the label did, its markers as written.
  it('turns a link to a node this workspace lacks into text that reads as its label, whatever its markers', () => {
    withCtx(ctx => {
      const labels = ['a *starred* word', 'C++ vs +C+', '=IF(x="203";1;0)', 'a `tick` pair', 'Q1 [*draft*]', '[[=x=]]']
      const ghost = (i: number) => `ff000000-0000-4000-a000-0000000001${String(i).padStart(2, '0')}`
      paste(ctx, null, endOfPlans, labels.map((label, i) => `* see ${formatOrgLink(ghost(i), label)} now\n`).join(''))
      const pasted = contents(ctx, PLANS).slice(1)
      expect(pasted.map(text => linkPieces(text))).toEqual(labels.map(label => [{ kind: 'text', text: `see ${label} now`, em: [] }]))
    })
  })

  it('reads indentation and Markdown as rows with depth, and task boxes', () => {
    withCtx(ctx => {
      const pasted = paste(ctx, null, endOfPlans, '- [ ] buy milk\n  - call `Ana`\nnext')
      expect(contents(ctx, PLANS)).toEqual(['first', 'buy milk', 'next'])
      const milk = present(pasted.rows[0]).blockId
      expect(contents(ctx, milk)).toEqual(['call ~Ana~'])
      expect(ctx.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(milk)).toBe('todo')
    })
  })
})

describe('a formula in a sentence, pasted as text (backlog #1570)', () => {
  it('keeps its formula in every row, stored at the workspace’s marks, and a load of the saved file reads it again', () => {
    withCtx(ctx => {
      writeSettingsToIndex(ctx.db, { ...DEFAULT_WORKSPACE_SETTINGS, numbers: numbersFor(',') }, 1)
      paste(ctx, null, endOfPlans, '- first {=1+2} apples\n  - second {=sum(1,5;2)} pears\nthird {=3*4}')
      const [first, third] = rowsUnder(ctx, PLANS).slice(1)
      expect([present(first)[1], present(third)[1]]).toEqual(['first {=1+2} apples', 'third {=3*4}'])
      expect(contents(ctx, present(first)[0])).toEqual(['second {=SUM(1.5;2)} pears'])
      const saved = renderWorkspace(ctx.db).text
      expect(saved).toContain('**** first {=1+2} apples\n')
      expect(saved).toContain('***** second {=SUM(1.5;2)} pears\n')
      const dir = mkdtempSync(join(tmpdir(), 'aleph-paste-rows-load-'))
      try {
        const loaded = openDatabase(dir)
        try {
          loadWorkspace(loaded, saved)
          expect(contents({ ...ctx, db: loaded }, PLANS)).toEqual(contents(ctx, PLANS))
        } finally {
          loaded.close()
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})

describe('a pasted drawer', () => {
  // A paste resolved a drawer's keys against every definition, the ones in the trash among them, where a load leaves
  // those out (EA4): the pasted row's fields read differently from a load of the files it saved (backlog #1346).
  // Since backlog #1366 a key naming a definition in the trash by its id binds it, as a load does.
  it('reads its fields as a load of the saved files reads them', () => {
    withCtx(ctx => {
      const trashedDue = createPropertyDefinition(ctx, 'Due', 'free', false).id
      trashBlock(ctx, trashedDue)
      const due = createPropertyDefinition(ctx, 'Due', 'free', false).id
      const mood = createPropertyDefinition(ctx, 'Mood', 'free', false).id
      trashBlock(ctx, mood)
      const pasted = paste(ctx, null, endOfPlans, `* A pasted row\n:PROPERTIES:\n:due: soon\n:prop@${mood}: calm\n:END:\n`)
      const row = pasted.rows[0]?.blockId
      const fields = (db: Ctx['db']) =>
        db.prepare('SELECT key, property_id FROM block_properties WHERE block_id = ? ORDER BY key').raw().all(row) as Array<[string, string | null]>
      expect(fields(ctx.db)).toEqual([
        ['Due', due],
        ['Mood', mood],
      ])
      const saved = renderWorkspace(ctx.db)
      const trash = renderTrash(ctx.db, saved.written).text
      const dir = mkdtempSync(join(tmpdir(), 'aleph-paste-rows-load-'))
      try {
        const loaded = openDatabase(dir)
        try {
          loadWorkspace(loaded, saved.text, { trash })
          expect(fields(loaded)).toEqual(fields(ctx.db))
        } finally {
          loaded.close()
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})

describe('a cut, pasted', () => {
  it('moves the rows back in with their IDs, and a mention of them still resolves', () => {
    withCtx(ctx => {
      const placement = present(placementUnder(ctx, MEETING, HOME))
      const payload = copy(ctx, { rows: [{ placementId: placement, blockId: MEETING }], mode: 'cut' })
      deleteRendering(ctx, placement)
      expect(contents(ctx, HOME)).not.toContain('Meeting')
      const pasted = paste(ctx, payload, endOfPlans)
      expect(pasted.rows[0]).toEqual({ placementId: placement, blockId: MEETING })
      expect(rowsUnder(ctx, PLANS).map(r => r[0])).toEqual([FIRST, MEETING])
      expect(rowsUnder(ctx, MEETING).map(r => r[0])).toEqual([BUDGET, JOSE, ANDRE])
      // A second paste of the same cut makes copies.
      const again = paste(ctx, payload, endOfPlans)
      expect(present(again.rows[0]).blockId).not.toBe(MEETING)
    })
  })

  it('places a cut clone again', () => {
    withCtx(ctx => {
      const placement = present(placementUnder(ctx, ANDRE, MEETING))
      const payload = copy(ctx, { rows: [{ placementId: placement, blockId: ANDRE }], mode: 'cut' })
      deleteRendering(ctx, placement)
      paste(ctx, payload, endOfPlans)
      expect(placementUnder(ctx, ANDRE, MEETING)).toBeUndefined()
      expect(placementUnder(ctx, ANDRE, PLANS)).toBeDefined()
    })
  })
})

describe('undo and redo', () => {
  it('take a paste back and put it back with the same IDs', () => {
    withCtx(ctx => {
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, MEETING, HOME)), blockId: MEETING }], mode: 'copy' })
      const pasted = paste(ctx, payload, endOfPlans)
      const copyId = present(pasted.rows[0]).blockId
      undoPasteRows(ctx, pasted.receipt)
      expect(contents(ctx, PLANS)).toEqual(['first'])
      const receipt = redoPasteRows(ctx, pasted.receipt)
      expect(rowsUnder(ctx, PLANS).map(r => r[0])).toEqual([FIRST, copyId])
      undoPasteRows(ctx, receipt)
      expect(contents(ctx, PLANS)).toEqual(['first'])
    })
  })

  it('put a cut back where the cut left it', () => {
    withCtx(ctx => {
      const placement = present(placementUnder(ctx, MEETING, HOME))
      const payload = copy(ctx, { rows: [{ placementId: placement, blockId: MEETING }], mode: 'cut' })
      deleteRendering(ctx, placement)
      const pasted = paste(ctx, payload, endOfPlans)
      undoPasteRows(ctx, pasted.receipt)
      expect(contents(ctx, PLANS)).toEqual(['first'])
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(placement)).toBe(HOME)
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(MEETING)).toBeDefined()
    })
  })

  it('give a replaced empty row back', () => {
    withCtx(ctx => {
      const pasted = paste(ctx, null, { kind: 'replace', placementId: present(placementUnder(ctx, EMPTY, HOME)) }, 'a\n  b')
      // The row it replaced is gone for good: nothing in the Trash (your answer of 2026-12-01).
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(EMPTY)).toBeUndefined()
      undoPasteRows(ctx, pasted.receipt)
      expect(rowsUnder(ctx, HOME).map(r => r[0])).toContain(EMPTY)
      redoPasteRows(ctx, pasted.receipt)
      expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(EMPTY)).toBeUndefined()
      expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(EMPTY)).toBeUndefined()
    })
  })
})

describe('Paste as Clones', () => {
  it('places the copied rows themselves', () => {
    withCtx(ctx => {
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, MEETING, HOME)), blockId: MEETING }], mode: 'copy' })
      const pasted = paste(ctx, payload, endOfPlans, '', true)
      expect(present(pasted.rows[0]).blockId).toBe(MEETING)
      expect(ctx.db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(MEETING, PLANS)).toBe(1)
      expect(pasted.receipt.placed).toHaveLength(1)
    })
  })
})

describe('Duplicate', () => {
  // A row its tag makes a task, its box taken off (Remove checkbox): a copy
  // of it has none either, made with Duplicate or copied and pasted (your
  // answer of 2026-11-23, docs/plans/every-paste-at-the-key.md), as a load
  // of its heading builds it. Text pasted from outside still takes the box
  // its tag gives.
  it("keeps a row's box off in its copy where its tag would give one", () => {
    withCtx(ctx => {
      setTagTask(ctx, findOrCreateTagBlock(ctx, 'task', 1_790_000_000_000), { mode: 'on', fieldId: null, doneId: null, todoId: null })
      const box = (id: string) => ctx.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as string | null
      expect(box(CALL)).toBe('todo')
      setTaskState(ctx, CALL, null)
      expect(box(CALL)).toBeNull()
      const duplicated = duplicateRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, CALL, HOME)), blockId: CALL }] })
      expect(box(present(duplicated.rows[0]).blockId)).toBeNull()
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, CALL, HOME)), blockId: CALL }], mode: 'copy' })
      expect(box(present(paste(ctx, payload, endOfPlans).rows[0]).blockId)).toBeNull()
      // A row with its box keeps it, ticked or not.
      setTaskState(ctx, CALL, 'done')
      const done = duplicateRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, CALL, HOME)), blockId: CALL }] })
      expect(box(present(done.rows[0]).blockId)).toBe('done')
      // From outside, the tag gives its box.
      expect(box(present(paste(ctx, null, endOfPlans, '* Water the plants  :task:\n').rows[0]).blockId)).toBe('todo')
    })
  })

  it('puts copies right after each run of rows, a clone row as a copy', () => {
    withCtx(ctx => {
      const rows = [
        { placementId: present(placementUnder(ctx, BUDGET, MEETING)), blockId: BUDGET },
        { placementId: present(placementUnder(ctx, JOSE, MEETING)), blockId: JOSE },
        { placementId: present(placementUnder(ctx, ANDRE, MEETING)), blockId: ANDRE },
      ]
      const made = duplicateRows(ctx, { rows })
      expect(contents(ctx, MEETING)).toEqual(['Agreed on budget', 'José', 'Bruno', 'Agreed on budget', 'José', 'Bruno'])
      const ids = rowsUnder(ctx, MEETING).map(r => r[0])
      expect(new Set(ids).size).toBe(6)
      expect(made.rows).toHaveLength(3)
      undoPasteRows(ctx, made.receipt)
      expect(contents(ctx, MEETING)).toEqual(['Agreed on budget', 'José', 'Bruno'])
    })
  })

  // A copy reads its row's drawer as a load does (docs/plans/every-paste-at-the-key.md):
  // the Template rows taken out of it stay out, and its view comes with it.
  it('keeps the Template rows taken out of the row out of its copy', () => {
    withCtx(ctx => {
      const trip = findOrCreateTagBlock(ctx, 'trip', 1_790_000_000_000)
      const template = ensureTagContainer(ctx, trip, TEMPLATE_KIND, 1_790_000_000_000)
      createBlock(ctx, 'Pack', null, template, 'a0')
      createBlock(ctx, 'Book', null, template, 'a1')
      addTag(ctx, PLANS, 'trip')
      const book = present(rowsUnder(ctx, PLANS).find(r => r[1] === 'Book'))[0]
      deleteRendering(ctx, present(placementUnder(ctx, book, PLANS)))
      expect(contents(ctx, PLANS)).toEqual(['Pack', 'first'])
      const made = duplicateRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, PLANS, HOME)), blockId: PLANS }] })
      expect(contents(ctx, present(made.rows[0]).blockId)).toEqual(['Pack', 'first'])
    })
  })

  // A Duplicate made at the key names every row it made, each row before its
  // rows (`CopyOp`), and its undo goes this way when the window can't replay
  // it: a row its row's take-away took with it is held already, and comes
  // back with it.
  it('takes back a receipt naming the copy\'s rows under it too, and puts each back', () => {
    withCtx(ctx => {
      const made = duplicateRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, PLANS, HOME)), blockId: PLANS }] })
      const copy = present(made.rows[0])
      const under = rowsUnder(ctx, copy.blockId).map(([blockId]) => ({ blockId, placementId: present(placementUnder(ctx, blockId, copy.blockId)) }))
      const receipt = { ...made.receipt, created: [copy, ...under] }
      undoPasteRows(ctx, receipt)
      expect(contents(ctx, HOME)).not.toContain(copy.blockId)
      expect(rowsUnder(ctx, HOME).filter(r => r[1] === 'Plans')).toHaveLength(1)
      redoPasteRows(ctx, receipt)
      expect(rowsUnder(ctx, HOME).filter(r => r[1] === 'Plans')).toHaveLength(2)
      expect(contents(ctx, copy.blockId)).toEqual(['first'])
    })
  })

  // A value typed on the row lives in the row's field (the user's answer on backlog #1481, 2026-12-09): a copy of the
  // row, made with Duplicate or copied and pasted, gets a node of its own for it, with the value's rows, so an edit of
  // one row's value leaves the other's. A value of a field whose values are nodes, and a node with a place of its own,
  // stay the one node, as a fill from the parent keeps them (`field-from-parent.ts`).
  it("gives the copy a node of its own for a value typed on the row, with the value's rows", () => {
    withCtx(ctx => {
      const status = createPropertyDefinition(ctx, 'Status', 'free', false).id
      const lead = createPropertyDefinition(ctx, 'Lead', 'free', false).id
      const people = createPropertyDefinition(ctx, 'People', 'free', true).id
      updatePropertyDefinition(ctx, people, { valuesMode: 'nodes' })
      const on = (propertyId: string) => ({ id: randomUUID(), blockId: PLANS, propertyId })
      const typed = present(addPropertyValue(ctx, on(status), 'Drafted', null).refBlockId)
      createBlock(ctx, 'Signed off by the board', null, typed, 'a0')
      const someone = present(addPropertyValue(ctx, on(people), 'Rita', null).refBlockId)
      addPropertyValue(ctx, on(lead), 'Bruno', ANDRE)
      const valueOf = (holder: string, propertyId: string) =>
        ctx.db
          .prepare('SELECT v.ref_block_id FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id WHERE bp.block_id = ? AND bp.property_id = ?')
          .pluck()
          .get(holder, propertyId) as string
      const text = (id: string) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
      const source = [{ placementId: present(placementUnder(ctx, PLANS, HOME)), blockId: PLANS }]
      const duplicated = present(duplicateRows(ctx, { rows: source }).rows[0]).blockId
      const pasted = present(paste(ctx, copy(ctx, { rows: source, mode: 'copy' }), { kind: 'end', parentId: HOME }).rows[0]).blockId
      const copies = [duplicated, pasted].map(row => valueOf(row, status))
      for (const [i, row] of [duplicated, pasted].entries()) {
        const own = present(copies[i])
        expect(own).not.toBe(typed)
        expect(text(own)).toBe('Drafted')
        expect(contents(ctx, own)).toEqual(['Signed off by the board'])
        expect(rowsUnder(ctx, own)[0]?.[0]).not.toBe(rowsUnder(ctx, typed)[0]?.[0])
        expect(valueOf(row, people)).toBe(someone)
        expect(valueOf(row, lead)).toBe(ANDRE)
      }
      expect(new Set(copies).size).toBe(2)
      updateBlock(ctx, present(copies[0]), 'Approved', null)
      expect(text(typed)).toBe('Drafted')
      expect(text(present(copies[1]))).toBe('Drafted')
    })
  })

  it('gives the copy its row\'s view', () => {
    withCtx(ctx => {
      const view = { sort: { by: 'text' as const, propertyId: null, desc: true }, groupPropertyId: null, hideDone: true, showFields: null, showPath: false }
      setBlockView(ctx, PLANS, view)
      const made = duplicateRows(ctx, { rows: [{ placementId: present(placementUnder(ctx, PLANS, HOME)), blockId: PLANS }] })
      expect(getBlockView(ctx.db, present(made.rows[0]).blockId)).toEqual(view)
    })
  })
})

describe('the payload', () => {
  it('is refused when its version is unknown, and the text pastes instead', () => {
    withCtx(ctx => {
      const payload = JSON.parse(copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, MEETING, HOME)), blockId: MEETING }], mode: 'copy' })) as RowsClipboardPayload
      const stale = JSON.stringify({ ...payload, version: 99 })
      paste(ctx, stale, endOfPlans, 'from the text\n  below')
      expect(contents(ctx, PLANS)).toEqual(['first', 'from the text'])
    })
  })
})

// A row's Properties outline links each definition, labelled with its name. Another workspace holds no definition of
// that id, so the paste takes the name (backlog #2201): until then each field read `prop@<id>`.
describe('rows pasted into another workspace', () => {
  /** The row `first`, its field `name` set to Oak, copied in a workspace of its own: the clipboard. */
  const copiedElsewhere = (name: string) =>
    withCtx((ctx) => {
      const propertyId = createPropertyDefinition(ctx, name, 'free', false).id
      addPropertyValue(ctx, { id: randomUUID(), blockId: FIRST, propertyId }, 'Oak', null)
      return copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, FIRST, PLANS)), blockId: FIRST }], mode: 'copy' })
    })

  const fields = (db: Ctx['db'], blockId: string) =>
    db
      .prepare(
        'SELECT bp.key, bp.property_id, b.content FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id JOIN blocks b ON b.id = v.ref_block_id WHERE bp.block_id = ?',
      )
      .raw()
      .all(blockId)

  /** Pasted here: the row's fields, what a load of the saved files reads of them, and whether those files name a field by id. */
  function pasteAndReload(ctx: Ctx, payload: string) {
    const row = present(paste({ ...ctx, workspace: 'other' }, payload, endOfPlans).rows[0]).blockId
    const here = fields(ctx.db, row)
    const saved = renderWorkspace(ctx.db).text
    const dir = mkdtempSync(join(tmpdir(), 'aleph-paste-rows-load-'))
    try {
      const loaded = openDatabase(dir)
      try {
        loadWorkspace(loaded, saved)
        return { here, loaded: fields(loaded, row), byId: saved.includes('prop@') }
      } finally {
        loaded.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  /** The row reading `expected` as pasted and as loaded, its files naming no field by id. */
  const reading = (expected: unknown[]) => ({ here: expected, loaded: expected, byId: false })

  it('takes the property of the same name here', () => {
    const payload = copiedElsewhere('Shelf')
    withCtx((ctx) => {
      const shelf = createPropertyDefinition(ctx, 'Shelf', 'free', false).id
      expect(pasteAndReload(ctx, payload)).toEqual(reading([['Shelf', shelf, 'Oak']]))
    })
  })

  it("keeps the field as the row's own under the name, where no property has it", () => {
    const payload = copiedElsewhere('Shelf')
    withCtx((ctx) => {
      expect(pasteAndReload(ctx, payload)).toEqual(reading([['Shelf', null, 'Oak']]))
    })
  })

  it('takes the property a load reads that name as', () => {
    const payload = copiedElsewhere('shelf')
    withCtx((ctx) => {
      const shelf = createPropertyDefinition(ctx, 'Shelf', 'free', false).id
      expect(pasteAndReload(ctx, payload)).toEqual(reading([['Shelf', shelf, 'Oak']]))
    })
  })

  it('keeps the definition by its id in the workspace it was copied in', () => {
    withCtx((ctx) => {
      const shelf = createPropertyDefinition(ctx, 'Shelf', 'free', false).id
      addPropertyValue(ctx, { id: randomUUID(), blockId: FIRST, propertyId: shelf }, 'Oak', null)
      const payload = copy(ctx, { rows: [{ placementId: present(placementUnder(ctx, FIRST, PLANS)), blockId: FIRST }], mode: 'copy' })
      const row = present(paste(ctx, payload, endOfPlans).rows[0]).blockId
      expect(fields(ctx.db, row)).toEqual([['Shelf', shelf, 'Oak']])
    })
  })
})

// A cut from a shared node is a delete, and its paste restores the row and moves it: moved out of the node, the row
// takes ids of its own (docs/plans/moved-out-row.md, case 7). Ana shares "Trip plan" with Bea, whose index this is;
// "Weekend" is another node shared with her.
describe('a cut from a shared node, pasted', () => {
  const TRIP = '019b5a10-0000-7000-8000-00000000d001'
  const FERRY = '019b5a10-0000-7000-8000-00000000d002'
  const MAP = '019b5a10-0000-7000-8000-00000000d003'
  const PACK = '019b5a10-0000-7000-8000-00000000d004'
  const NOTES = '019b5a10-0000-7000-8000-00000000d005'
  const WEEKEND = '019b5a10-0000-7000-8000-00000000d006'
  const TIMES = '019b5a10-0000-7000-8000-00000000d007'
  const room = (key: string): SharedRoom => ({ room: key.repeat(32), relay: 'wss://relay.example', openedAt: '2026-12-30T09:00:00.000Z', owner: 'cd'.repeat(32), theirs: true, stay: 2 })
  const idOf = (id: string, key = 'ab'): string => takenOutIdOf(room(key).room, 2, id, 0)
  const TRIP_SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Trip plan
${drawer(TRIP)}**** Book the ferry
${drawer(FERRY)}***** The harbour map
${drawer(MAP)}**** Pack the maps
${drawer(PACK)}*** Weekend
${drawer(WEEKEND)}**** Read the ferry times
${drawer(TIMES)}*** Notes
${drawer(NOTES)}** Library
${drawer(LIBRARY)}`

  function withShared(fn: (ctx: Ctx) => void): void {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-paste-shared-'))
    try {
      const db = openDatabase(dir)
      try {
        loadWorkspace(db, TRIP_SOURCE)
        const ctx: Ctx = { db, requestOrgSync: () => {}, workspace: 'test' }
        moveHomeToShared(ctx, TRIP, room('ab'))
        moveHomeToShared(ctx, WEEKEND, room('ef'))
        fn(ctx)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  const has = (ctx: Ctx, id: string): boolean => ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
  const inTrash = (ctx: Ctx, id: string): boolean => ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
  const parentOf = (ctx: Ctx, placement: string): unknown => ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(placement)

  /** Bea's cut of "Book the ferry" out of Trip plan, and its place. */
  function cutFerry(ctx: Ctx): { payload: string; placement: string } {
    const placement = present(placementUnder(ctx, FERRY, TRIP))
    const payload = copy(ctx, { rows: [{ placementId: placement, blockId: FERRY }], mode: 'cut' })
    deleteRendering(ctx, placement)
    return { payload, placement }
  }

  it('takes the row out under ids of its own, its undo puts it back where the cut left it under its old id, and its redo takes it out under the same new ids', () => {
    withShared((ctx) => {
      const { payload, placement } = cutFerry(ctx)
      const pasted = paste(ctx, payload, { kind: 'end', parentId: NOTES })
      expect(pasted.rows[0]?.blockId).toBe(idOf(FERRY))
      expect(rowsUnder(ctx, NOTES).map((r) => r[0])).toEqual([idOf(FERRY)])
      expect(rowsUnder(ctx, idOf(FERRY)).map((r) => r[0])).toEqual([idOf(MAP)])
      expect([has(ctx, FERRY), has(ctx, MAP)]).toEqual([false, false])
      expect(pasted.receipt.restored[0]?.takenOut?.root).toEqual([FERRY, idOf(FERRY)])

      undoPasteRows(ctx, pasted.receipt)
      expect(has(ctx, idOf(FERRY))).toBe(false)
      expect(parentOf(ctx, placement)).toBe(TRIP)
      expect(inTrash(ctx, FERRY)).toBe(true)
      expect(rowsUnder(ctx, NOTES)).toEqual([])

      const again = redoPasteRows(ctx, pasted.receipt)
      expect(rowsUnder(ctx, NOTES).map((r) => r[0])).toEqual([idOf(FERRY)])
      expect(has(ctx, FERRY)).toBe(false)
      // And the redo's undo puts it back again.
      undoPasteRows(ctx, again)
      expect(parentOf(ctx, placement)).toBe(TRIP)
      expect(inTrash(ctx, FERRY)).toBe(true)
    })
  })

  // Bea cut "The harbour map", and Ana sent "Book the ferry", the row it stood under, to the Trash since. The map keeps
  // a place outside the Trash, a pin, which the guard keeps a row of a shared node from and is set here by hand: it is
  // the state in which its restore brings it back outside the node, under ids of its own, before the paste moves it.
  it('lands a row its restore took out under the ids it took, and its undo and redo repeat', () => {
    withShared((ctx) => {
      const placement = present(placementUnder(ctx, MAP, FERRY))
      const payload = copy(ctx, { rows: [{ placementId: placement, blockId: MAP }], mode: 'cut' })
      deleteRendering(ctx, placement)
      asSharing(ctx.db, () => {
        trashBlock(ctx, FERRY)
      })
      ctx.db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES ('pin-of-the-map', ?, ?, 'a0', 9e12, 0)").run(MAP, FAVORITES_BLOCK_ID)
      const pasted = paste(ctx, payload, { kind: 'end', parentId: NOTES })
      expect(pasted.rows[0]?.blockId).toBe(idOf(MAP))
      expect(rowsUnder(ctx, NOTES).map((r) => r[0])).toEqual([idOf(MAP)])
      expect(has(ctx, MAP)).toBe(false)
      expect(pasted.receipt.restored[0]?.takenOut?.root).toEqual([MAP, idOf(MAP)])
      // Its pin stays where it was: the paste moved the place the restore filed in the Library.
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(idOf(MAP))).toEqual([FAVORITES_BLOCK_ID, NOTES].sort())

      // Each undo puts the row back in the Trash as the node's entry, under its old id and in its old places, as the
      // cut left it; each redo takes it out under the same new ids and moves it into the Notes again (backlog #2446).
      const parents = (id: string): unknown[] => ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id)
      let receipt = pasted.receipt
      for (let round = 0; round < 2; round++) {
        undoPasteRows(ctx, receipt)
        expect(has(ctx, idOf(MAP))).toBe(false)
        expect(inTrash(ctx, MAP)).toBe(true)
        expect(rowsUnder(ctx, NOTES)).toEqual([])
        expect(parents(MAP)).toEqual([FAVORITES_BLOCK_ID, FERRY].sort())
        expect(theirsTrash(ctx.db, [TRIP]).get(MAP)).toBe(TRIP)

        receipt = redoPasteRows(ctx, receipt)
        expect(rowsUnder(ctx, NOTES).map((r) => r[0])).toEqual([idOf(MAP)])
        expect(receipt.restored[0]?.takenOut?.root).toEqual([MAP, idOf(MAP)])
        expect(parents(idOf(MAP))).toEqual([FAVORITES_BLOCK_ID, NOTES].sort())
        expect(has(ctx, MAP)).toBe(false)
      }
    })
  })

  it('keeps every id when it is pasted inside the same node', () => {
    withShared((ctx) => {
      const { payload } = cutFerry(ctx)
      const pasted = paste(ctx, payload, { kind: 'end', parentId: PACK })
      expect(pasted.rows[0]?.blockId).toBe(FERRY)
      expect(pasted.receipt.restored[0]?.takenOut).toBeUndefined()
      expect(rowsUnder(ctx, PACK).map((r) => r[0])).toEqual([FERRY])
    })
  })

  it('takes ids of its own pasted into another shared node, and its undo puts it back in the first under its old ids', () => {
    withShared((ctx) => {
      const { payload, placement } = cutFerry(ctx)
      const pasted = paste(ctx, payload, { kind: 'end', parentId: TIMES })
      expect(rowsUnder(ctx, TIMES).map((r) => r[0])).toEqual([idOf(FERRY)])
      expect(has(ctx, FERRY)).toBe(false)
      undoPasteRows(ctx, pasted.receipt)
      expect(rowsUnder(ctx, TIMES)).toEqual([])
      expect(parentOf(ctx, placement)).toBe(TRIP)
      expect(inTrash(ctx, FERRY)).toBe(true)
      expect(has(ctx, MAP)).toBe(true)
    })
  })
})
