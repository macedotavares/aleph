// Undo of a rename puts back exactly what its labels did
// (docs/plans/clones-pills-links.md, item 7). Undo used to write the old
// text and relabel backwards, which also took a label that said the new
// name before the rename, and left the other name the new main name took
// dropped. Now the relabel returns what it changed, and undo restores that.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addTag, getBlock, renameTag, updateBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { restoreLabels, settleLabels, takeRelabelReceipt, writtenLabel } from './labels.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MARTA = 'ru000000-0000-4000-a000-000000000001'
const DINNER = 'ru000000-0000-4000-a000-000000000002'
const NICK = 'ru000000-0000-4000-a000-000000000003'
const ME = 'ru000000-0000-4000-a000-000000000004'
const SPOUSE = 'ru000000-0000-4000-a000-000000000005'

/** "marta", also "Sofi": mentioned by her name, and by her other name; a field holds her. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** marta\n${drawer(MARTA, ':ALIASES: Sofi\n')}` +
  `*** Jantar com [[id:${MARTA}][marta]] hoje\n${drawer(DINNER)}` +
  `*** A [[id:${MARTA}][Sofi]] riu-se\n${drawer(NICK)}` +
  `*** Eu\n${drawer(ME, `:spouse: [[id:${MARTA}][marta]]\n`)}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** spouse\n${drawer(SPOUSE, ':TYPE: free\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-rename-undo-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const text = (ctx: Ctx, id: string) => getBlock(ctx, id).content
const names = (ctx: Ctx) => ctx.db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(MARTA)
/** The value's label as the file writes it: a label that follows Marta is stored empty (EA15b part 2). */
const valueLabel = (ctx: Ctx) =>
  writtenLabel(ctx.db, ctx.db.prepare('SELECT id FROM block_property_values WHERE ref_block_id = ?').pluck().get(MARTA) as string)

/** Undo of a text step, as the history replays it. */
function undo(ctx: Ctx, before: string, receipt: ReturnType<typeof settleLabels>) {
  updateBlock(ctx, MARTA, before, null, { labels: 'keep' })
  if (receipt !== null) restoreLabels(ctx, receipt)
}

describe('undo of a rename', () => {
  it('typed to one of her other names: every label and the other name come back', () => {
    withCtx(ctx => {
      const before = { dinner: text(ctx, DINNER), nick: text(ctx, NICK), names: names(ctx), value: valueLabel(ctx) }
      updateBlock(ctx, MARTA, 'Sof', null, { labels: 'later' })
      updateBlock(ctx, MARTA, 'Sofi', null, { labels: 'later' })
      const receipt = settleLabels(ctx, MARTA)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Sofi]] hoje`)
      expect(names(ctx)).toBeNull()
      undo(ctx, 'marta', receipt)
      expect(text(ctx, MARTA)).toBe('marta')
      expect({ dinner: text(ctx, DINNER), nick: text(ctx, NICK), names: names(ctx), value: valueLabel(ctx) }).toEqual(before)
    })
  })

  it('made in one write: its receipt waits for the step that records it', () => {
    withCtx(ctx => {
      updateBlock(ctx, MARTA, 'Marta Pereira', null)
      const receipt = takeRelabelReceipt(ctx.db, MARTA)
      expect(receipt?.content).toBe('Marta Pereira')
      expect(receipt?.texts.map(t => t.id)).toEqual([DINNER])
      // Taken once.
      expect(takeRelabelReceipt(ctx.db, MARTA)).toBeNull()
      undo(ctx, 'marta', receipt)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
      expect(valueLabel(ctx)).toBe('marta')
    })
  })

  it('leaves a text edited since as it is now', () => {
    withCtx(ctx => {
      updateBlock(ctx, MARTA, 'Marta Pereira', null)
      const receipt = takeRelabelReceipt(ctx.db, MARTA)
      updateBlock(ctx, DINNER, `Jantar com [[id:${MARTA}][Marta Pereira]] amanhã`, null)
      undo(ctx, 'marta', receipt)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta Pereira]] amanhã`)
    })
  })
})

// A rename edits the renamed node alone (EA13, question 9,
// docs/plans/ea13-devices-in-sync.md): the rows that show its name show the
// new one and keep their edit time, so a rename is one change between devices.
describe('a rename and the rows that show the name', () => {
  const edited = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(id) as number

  it("keeps a mention's row's edit time, and its undo too", () => {
    withCtx(ctx => {
      const before = edited(ctx, DINNER)
      updateBlock(ctx, MARTA, 'Marta Pereira', null)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][Marta Pereira]] hoje`)
      expect(edited(ctx, DINNER)).toBe(before)
      expect(edited(ctx, MARTA)).toBeGreaterThan(before)
      undo(ctx, 'marta', takeRelabelReceipt(ctx.db, MARTA))
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${MARTA}][marta]] hoje`)
      expect(edited(ctx, DINNER)).toBe(before)
    })
  })

  it("keeps a tag's carriers' edit time", () => {
    withCtx(ctx => {
      addTag(ctx, DINNER, 'plans')
      ctx.db.prepare('UPDATE blocks SET updated_at = 1 WHERE id = ?').run(DINNER)
      renameTag(ctx, 'plans', 'outings')
      expect(ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(DINNER)).toEqual(['outings'])
      expect(edited(ctx, DINNER)).toBe(1)
    })
  })
})
