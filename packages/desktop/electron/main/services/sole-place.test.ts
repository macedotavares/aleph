// A jump's path (docs/plans/library-out-of-paths.md; Miguel's answer of
// 2026-10-08): a node with one place outside the Library and the pins opens
// through it, `solePlace`; with none, or several, a jump keeps the home path.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getBlockBreadcrumbs } from './placements.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const PEOPLE = 'sp000000-0000-4000-a000-000000000001'
const JOSE = 'sp000000-0000-4000-a000-000000000002'
const TAREFAS = 'sp000000-0000-4000-a000-000000000003'
const ZEFERINO = 'sp000000-0000-4000-a000-000000000004'
const TWICE = 'sp000000-0000-4000-a000-000000000005'
const ELSEWHERE = 'sp000000-0000-4000-a000-000000000006'
const NOTE = 'sp000000-0000-4000-a000-000000000007'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** People
${drawer(PEOPLE)}**** José Silva  :pessoa:
${drawer(JOSE)}**** Twice
${drawer(TWICE)}*** Tarefas
${drawer(TAREFAS, ':KIND: search\n')}*** Elsewhere
${drawer(ELSEWHERE)}**** [[id:${TWICE}][Twice]]
** Library
${drawer(LIBRARY)}*** Zeferino  :pessoa:
${drawer(ZEFERINO)}**** a note under Zeferino
${drawer(NOTE)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${TAREFAS}][Tarefas]]
*** [[id:${JOSE}][José Silva]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-sole-place-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, ORG)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a jump through a node\'s one place', () => {
  it('names the place outside the Library and the pins, tagged or not', () =>
    withCtx((ctx) => {
      expect(getBlockBreadcrumbs(ctx, JOSE).solePlace).toEqual([HOME, PEOPLE])
      expect(getBlockBreadcrumbs(ctx, TAREFAS).solePlace).toEqual([HOME])
    }))

  it('is absent for a node in the Library alone, a row under one, and a node in several places', () =>
    withCtx((ctx) => {
      expect(getBlockBreadcrumbs(ctx, ZEFERINO).solePlace).toBeUndefined()
      // Its one place is under Zeferino, whose path runs through the Library: no path names it.
      expect(getBlockBreadcrumbs(ctx, NOTE).solePlace).toBeUndefined()
      expect(getBlockBreadcrumbs(ctx, ZEFERINO).ancestors).toEqual([LIBRARY])
      expect(getBlockBreadcrumbs(ctx, TWICE).solePlace).toBeUndefined()
    }))
})
