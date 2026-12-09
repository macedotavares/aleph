// A formula row goes by its name wherever a line names it (FX2 step 6,
// docs/plans/fx2-formula-rows.md): `labelOf` gives a link line its label,
// as it gives a code block its first line (C3). Its placement line under
// another row, and the trash file's place of a row trashed under it, read
// `Rent`, never the whole `Rent =800`.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { trashBlock } from '../services/trash.js'
import { loadFiles } from './load-files.js'
import { renderFolder } from './sync.js'
import { renderTrash } from './trash-render.js'

const RENT = 'f0a1e000-0000-4000-a000-000000000001'
const UNDER = 'f0a1e000-0000-4000-a000-000000000002'
const HOLDER = 'f0a1e000-0000-4000-a000-000000000003'

const drawerOf = (id: string, kind?: string) =>
  `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-12-01 Tue 10:00]\n${kind === undefined ? '' : `:KIND: ${kind}\n`}:END:\n`

/** Home holding the formula `Rent =800` with a row under it, and a row that places it again by a link line its old text labels. */
const TEXT =
  `* Root\n${drawerOf(ROOT_BLOCK_ID)}** Home\n${drawerOf(HOME_BLOCK_ID)}` +
  `*** Rent =800\n${drawerOf(RENT, 'formula')}**** A row under it\n${drawerOf(UNDER)}` +
  `*** A holder\n${drawerOf(HOLDER)}**** [[id:${RENT}][Rent =800]]\n`

describe('a formula is named by its name wherever a line names it (FX2)', () => {
  it('its placement line under another row, and the trash file’s place of a row trashed under it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-formula-lines-'))
    const db = openDatabase(dir)
    try {
      loadFiles(db, TEXT, { zone: hostTimeZone(), trash: '', now: Date.UTC(2026, 11, 3, 12) })
      expect(present(renderFolder(db).files.get('home.org'))).toContain(`\n** [[id:${RENT}][Rent]]\n`)
      trashBlock({ db, requestOrgSync: () => {} }, UNDER)
      const rendered = renderFolder(db)
      expect(renderTrash(db, rendered.written).text).toMatch(new RegExp(`:TRASHED_FROM\\+?: \\[\\[id:${RENT}\\]\\[Rent\\]\\]\\n`, 'u'))
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
