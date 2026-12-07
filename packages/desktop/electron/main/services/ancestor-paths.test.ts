// The paths a list's rows show, read a level at a time for every row at once
// (EA15b part 18, E99, docs/plans/ea15-the-budgets.md): a call runs the same
// statements for 1,000 rows as for 50, and each path is the one the walk a
// row at a time found: through a row's place outside the Library first, the
// Root left out, a node with no row of its own under its first live holder.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { counted } from '../../../test-support/counted.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { buildAncestorPaths } from './ancestor-paths.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-28 Sat 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const id = (n: number) => `a7000000-0000-4000-a000-${String(n).padStart(12, '0')}`

/** Home holding `count` chains of five levels, each chain's top also filed in the Library. */
function source(count: number): string {
  let home = ''
  let library = ''
  for (let c = 0; c < count; c++) {
    for (let level = 0; level < 5; level++) home += `${'*'.repeat(3 + level)} Chain ${c} level ${level}\n${drawer(id(c * 10 + level))}`
    library += `*** [[id:${id(c * 10)}][Chain ${c} level 0]]\n`
  }
  return `* Root\n${drawer(ROOT)}** Library\n${drawer(LIBRARY)}${library}** Home\n${drawer(HOME)}${home}`
}

const made: Array<{ db: Database; dir: string }> = []
afterEach(() => {
  for (const { db, dir } of made.splice(0)) {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

function open(count: number): Ctx {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-ancestor-paths-'))
  const db = openDatabase(dir)
  made.push({ db, dir })
  loadWorkspace(db, source(count))
  return { db, requestOrgSync: () => {} }
}

describe("a list's paths", () => {
  it('climb a level at a time for every row: the same statements for 1,000 rows as for 50', () => {
    const runs = (count: number) => {
      const ctx = open(count)
      const leaves = Array.from({ length: count }, (_, c) => id(c * 10 + 4))
      return counted(ctx.db, () => buildAncestorPaths(ctx, leaves))
    }
    const small = runs(50)
    const large = runs(1_000)
    expect(large.runs).toBe(small.runs)
    expect(large.runs).toBeLessThanOrEqual(16)
    // Each path from Home down, the Root left out, through the chain's place under Home and not its Library entry.
    const path = present(large.result.get(id(7 * 10 + 4)))
    expect(path.map((e) => e.content)).toEqual(['Home', 'Chain 7 level 0', 'Chain 7 level 1', 'Chain 7 level 2', 'Chain 7 level 3', 'Chain 7 level 4'])
  })
})
