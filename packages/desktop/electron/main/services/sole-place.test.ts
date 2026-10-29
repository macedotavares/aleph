// A jump's path (docs/plans/library-out-of-paths.md; Miguel's answers of
// 2026-10-08 and 2026-10-28): a node outside the Library with one place
// outside it and the pins opens through it, `solePlace`, the path stopping
// at the nearest node the Library holds; a node the Library holds, or one
// with no such place or several, keeps the home path, with no path shown.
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
const UNDER_HELENA = 'sp000000-0000-4000-a000-00000000000d'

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
${drawer(HELENA)}***** what she said next
${drawer(UNDER_HELENA)}*** Both  :reuniao:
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
  it('names the place outside the Library and the pins, for a node outside the Library', () =>
    withCtx((ctx) => {
      expect(getBlockBreadcrumbs(ctx, TAREFAS).solePlace).toEqual([HOME])
      expect(getBlockBreadcrumbs(ctx, TAREFAS).solePathFrom).toBeUndefined()
    }))

  it('is absent for a node the Library holds, whatever its other places, and a node in several places', () =>
    withCtx((ctx) => {
      // José, tagged, lives in Home › People besides the Library; Kickoff
      // has a link line under its day; Zeferino is in the Library alone
      // (Miguel's answer of 2026-10-28: Command Center, opened from a
      // meeting's projecto, showed the row it was first made under).
      for (const id of [JOSE, KICKOFF, ZEFERINO]) {
        expect(getBlockBreadcrumbs(ctx, id).solePlace).toBeUndefined()
        expect(getBlockBreadcrumbs(ctx, id).ancestors).toEqual([LIBRARY])
      }
      expect(getBlockBreadcrumbs(ctx, TWICE).solePlace).toBeUndefined()
    }))

  it('stops a path at the nearest node the Library holds', () =>
    withCtx((ctx) => {
      // A row under Kickoff opens under Kickoff, as one under Zeferino under
      // Zeferino and one under Both under Both (TASKS.md, Outliner,
      // 2026-10-18: "Helena: Usam, mas de outra maneira…" from Recent).
      for (const [row, node] of [[HELENA, KICKOFF], [NOTE, ZEFERINO], [UNDER_BOTH, BOTH]] as const) {
        expect(getBlockBreadcrumbs(ctx, row).solePlace).toEqual([LIBRARY, node])
        expect(getBlockBreadcrumbs(ctx, row).solePathFrom).toBe(1)
      }
      // Deeper, the path runs from Kickoff down.
      expect(getBlockBreadcrumbs(ctx, UNDER_HELENA).solePlace).toEqual([LIBRARY, KICKOFF, HELENA])
      expect(getBlockBreadcrumbs(ctx, UNDER_HELENA).solePathFrom).toBe(1)
    }))
})
