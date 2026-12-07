// Change 7 (docs/plans/emacs-org-file.md): a user field whose key is one Org
// gives a meaning, or one of Aleph's own, in any case, is written with its
// definition's id suffix, since Org compares keys without case and Emacs
// would read `:priority:` as Org's PRIORITY. A file written before keeps its
// plain key until the line is written again, and both read back to the field.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { getBlockProperties } from '../services/block-properties.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { writtenLabel } from '../services/labels.js'
import { writtenValues } from '../../../test-support/org-text.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPS = '00000000-0000-0000-0000-000000000005'
const PRIORITY = 'a7000000-0000-4000-a000-000000000001'
const STATUS = 'a7000000-0000-4000-a000-000000000002'
const TASK = 'a7100000-0000-4000-a000-000000000001'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// Written before change 7: the plain key.
const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Write the report', TASK, ':priority: alta\n:status: open\n') +
  h(2, 'Properties', PROPS) +
  h(3, 'Priority', PRIORITY, ':TYPE: free\n:MULTI: false\n') +
  h(3, 'Status', STATUS, ':TYPE: free\n:MULTI: false\n')

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-reserved-keys-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A field's first value on the task, its label as shown (EA15b part 2). */
const valueOf = (ctx: Ctx, propertyId: string) => {
  const v = getBlockProperties(ctx, TASK).find(p => p.propertyId === propertyId)?.values[0]
  return v === undefined ? undefined : (writtenLabel(ctx.db, v.id) ?? v.value)
}

describe('a field whose key is a reserved name', () => {
  it('reads from its plain key, is written with its id, and reads back the same', () => {
    const written = withDb(SOURCE, ctx => {
      expect(valueOf(ctx, PRIORITY)).toBe('alta')
      expect(valueOf(ctx, STATUS)).toBe('open')
      return serializeWorkspace(ctx.db)
    })
    // Each property's heading names its definition by `:PROPERTY:`, its title
    // the name, which no drawer key reads: a reserved name needs no `@id`
    // (docs/plans/fields-as-rows.md). A text value's node is its heading.
    const values = writtenValues(written, TASK).map(v => [v.property, v.definition, v.title, v.id !== null])
    expect(values.sort()).toEqual([['Priority', PRIORITY, 'alta', true], ['Status', STATUS, 'open', true]])
    expect(written).not.toMatch(/^:(priority|status)/m)
    withDb(written, ctx => {
      expect(valueOf(ctx, PRIORITY)).toBe('alta')
      expect(valueOf(ctx, STATUS)).toBe('open')
      expect(serializeWorkspace(ctx.db)).toBe(written)
    })
  })
})
