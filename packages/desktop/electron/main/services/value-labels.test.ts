// A value's label that follows its node is stored empty and read from the
// node (EA15b part 2, docs/plans/ea15-the-budgets.md): the index, the window's
// read, the files, and a name changed by any path reaching the holders' files
// and the next change set.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { ChangeSets } from '../change-sets.js'
import { getBlockProperties, updateBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { settleLabels, writtenLabel } from './labels.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MARTA = 'vl000000-0000-4000-a000-000000000001'
const ME = 'vl000000-0000-4000-a000-000000000002'
const NOTES = 'vl000000-0000-4000-a000-000000000003'
const SPOUSE = 'vl000000-0000-4000-a000-000000000004'
const WHEN = 'vl000000-0000-4000-a000-000000000005'
const DINNER = 'vl000000-0000-4000-a000-000000000006'

/** Marta, held by a field that says her name and by one with a label of its own; a Date value beside them. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** marta\n${drawer(MARTA)}` +
  `*** Eu\n${drawer(ME, `:spouse: [[id:${MARTA}][marta]]\n`)}` +
  `*** Notas\n${drawer(NOTES, `:spouse: [[id:${MARTA}][Mãe]]\n`)}` +
  `*** Jantar\n${drawer(DINNER, ':quando: 2026-09-25\n')}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** spouse\n${drawer(SPOUSE, ':TYPE: free\n')}` +
  `*** quando\n${drawer(WHEN, ':TYPE: date\n:MULTI: false\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-value-labels-'))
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

const stored = (ctx: Ctx, holder: string, property: string) =>
  ctx.db
    .prepare('SELECT v.value FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND bp.property_id = ?')
    .pluck()
    .get(holder, property) as string
/** The holder's label as the files write it and a view sorts by it; the window reads it as stored. */
const shown = (ctx: Ctx, holder: string) => writtenLabel(ctx.db, getBlockProperties(ctx, holder).find(p => p.propertyId === SPOUSE)!.values[0]!.id)
/** The text the writer's render gave every file it wrote, joined. */
const rendered = (writer: OrgWriter) => [...writer.render().files.values()].join('\n')

describe('a label that follows its node', () => {
  it('is stored empty and read from the node; a label of your own and a date keep their text', () => {
    withCtx(ctx => {
      expect(stored(ctx, ME, SPOUSE)).toBe('')
      expect(stored(ctx, NOTES, SPOUSE)).toBe('Mãe')
      expect(stored(ctx, DINNER, WHEN)).toBe('2026-09-25')
      expect(shown(ctx, ME)).toBe('marta')
      expect(shown(ctx, NOTES)).toBe('Mãe')
      const out = serializeWorkspace(ctx.db)
      expect(out).toContain(`:spouse: [[id:${MARTA}][marta]]`)
      expect(out).toContain(`:spouse: [[id:${MARTA}][Mãe]]`)
    })
  })

  it('follows a name put back with no relabel, as an undo writes it: the holders are named once and their files take it', () => {
    withCtx(ctx => {
      const writer = new OrgWriter(ctx.db)
      writer.install()
      writer.render()
      const changes = new ChangeSets(ctx.db)
      changes.install()
      updateBlock(ctx, MARTA, 'Marta Pereira', null, { labels: 'keep' })
      expect(shown(ctx, ME)).toBe('Marta Pereira')
      expect(changes.drain()?.fields).toContain(ME)
      // Told once: the next change set names it no more.
      updateBlock(ctx, DINNER, 'Jantar fora', null)
      expect(changes.drain()?.fields ?? []).not.toContain(ME)
      const out = rendered(writer)
      expect(out).toContain(`:spouse: [[id:${MARTA}][Marta Pereira]]`)
      expect(out).toContain(`:spouse: [[id:${MARTA}][Mãe]]`)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get()).toBe(0)
    })
  })

  it("keeps the name from before a rename's typing in the files until the edit ends", () => {
    withCtx(ctx => {
      const writer = new OrgWriter(ctx.db)
      writer.install()
      writer.render()
      updateBlock(ctx, MARTA, 'Marta', null, { labels: 'later' })
      updateBlock(ctx, MARTA, 'Marta Pereira', null, { labels: 'later' })
      // Its own heading writes the new text; its holders' lines wait.
      const typing = rendered(writer)
      expect(typing).not.toContain(`[[id:${MARTA}][Marta Pereira]]`)
      expect(serializeWorkspace(ctx.db)).toContain(`:spouse: [[id:${MARTA}][marta]]`)
      settleLabels(ctx, MARTA)
      expect(rendered(writer)).toContain(`:spouse: [[id:${MARTA}][Marta Pereira]]`)
    })
  })
})
