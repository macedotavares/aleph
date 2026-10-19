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
const DAY = 'sp000000-0000-4000-a000-000000000008'
const KICKOFF = 'sp000000-0000-4000-a000-000000000009'
const HELENA = 'sp000000-0000-4000-a000-00000000000a'
const BOTH = 'sp000000-0000-4000-a000-00000000000b'
const UNDER_BOTH = 'sp000000-0000-4000-a000-00000000000c'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** People
${drawer(PEOPLE)}**** José Silva  :pessoa:
${drawer(JOSE)}**** Twice
${drawer(TWICE)}*** Tarefas
${drawer(TAREFAS, ':KIND: search\n')}*** Elsewhere
${drawer(ELSEWHERE)}**** [[id:${TWICE}][Twice]]
**** [[id:${BOTH}][Both]]
*** Tuesday, 10 February
${drawer(DAY)}**** [[id:${KICKOFF}][Kickoff]]
**** [[id:${BOTH}][Both]]
** Library
${drawer(LIBRARY)}*** Zeferino  :pessoa:
${drawer(ZEFERINO)}**** a note under Zeferino
${drawer(NOTE)}*** Kickoff  :reuniao:
${drawer(KICKOFF)}**** Helena: usam, mas de outra maneira
${drawer(HELENA)}*** Both  :reuniao:
${drawer(BOTH)}**** a row under Both
${drawer(UNDER_BOTH)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${TAREFAS}][Tarefas]]
*** [[id:${JOSE}][José Silva]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
*** reuniao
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
      // A row under a Library node with two places outside it: no path, as the node has none.
      expect(getBlockBreadcrumbs(ctx, UNDER_BOTH).solePlace).toBeUndefined()
    }))

  it('reads a row under a Library node through that node\'s one place outside it', () =>
    withCtx((ctx) => {
      // Kickoff lives in the Library, with a link line under the day: the
      // row under it opens with the path the outline gives it (TASKS.md,
      // Outliner, 2026-10-18: "Helena: Usam, mas de outra maneira…" from
      // Recent).
      expect(getBlockBreadcrumbs(ctx, KICKOFF).solePlace).toEqual([HOME, DAY])
      expect(getBlockBreadcrumbs(ctx, HELENA).solePlace).toEqual([HOME, DAY, KICKOFF])
    }))
})
