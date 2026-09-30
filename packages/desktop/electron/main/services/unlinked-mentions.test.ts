// Unlinked mentions leave out property definitions (TASKS.md, filed
// 2026-09-29): the "Pessoas" search node listed four, two of them the field
// called "pessoas", once under Properties and once as its binding in a
// tag's Fields. A field's name is schema, never a mention of a node.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getUnlinkedMentions } from './placements.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const PESSOAS = 'aa000000-0000-4000-a000-000000000001'
const NOTE = 'aa000000-0000-4000-a000-000000000002'
const FIELD = 'aa000000-0000-4000-a000-000000000003'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Pessoas\n${drawer(PESSOAS)}` +
  `*** Falar com as pessoas da equipa\n${drawer(NOTE)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** projeto\n` +
  `**** Fields\n${drawer('cc000000-0000-4000-a000-000000000001', ':KIND: fields\n')}` +
  `***** [[ref:${FIELD}][pessoas]]\n` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** pessoas\n${drawer(FIELD, ':TYPE: text\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-unlinked-'))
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

describe('unlinked mentions', () => {
  it('list a row that names the node, and no field of that name', () => {
    withCtx((ctx) => {
      const { entries, total } = getUnlinkedMentions(ctx, PESSOAS, 50, 0)
      expect(entries.map(e => e.block.id)).toEqual([NOTE])
      expect(total).toBe(1)
    })
  })
})
