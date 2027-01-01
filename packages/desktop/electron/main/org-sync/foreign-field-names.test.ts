// A file moved in from another workspace names a field by a definition only that workspace holds (backlog #2368).
// Its Properties outline links the definition's id with the name it was written under, `[[id:X][Shelf]]`. A load
// and a reload read the key as a paste does (`drawerKeysHere`): this workspace's property of that name, else a field
// of the row's own under the name, and the next write keeps the name. Where the definition exists, its id decides.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from './load-files.js'
import { reloadByHeading } from './reload-plan.js'
import { renderWorkspace } from './sync.js'
import { renderTrash } from './trash-render.js'
import { graphDiff, graphOf } from './test-support.js'
import type { WorkspaceTexts } from './reload-types.js'
import { createPropertyDefinition } from '../services/property-definitions.js'
import { syncTagTemplate } from '../services/tag-blocks.js'

const NOW = Date.UTC(2026, 11, 31, 12)
const STAMP = '[2026-12-31 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ROW = '01a00000-0000-7000-8000-0000000023a1'
/** A definition only the other workspace holds. */
const FOREIGN = '01a00000-0000-7000-8000-0000000023f1'
/** The value's node, its id as the other workspace wrote it. */
const OAK = '01a00000-0000-7000-8000-0000000023b1'
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** A row moved in\n${drawer(ROW)}** Library\n${drawer('00000000-0000-0000-0000-000000000002')}`

/** The files of a workspace holding the row, with a property of `defined`'s name, or none. */
function workspaceFiles(dir: string, defined: string | null): { texts: WorkspaceTexts; def: string | null } {
  const db = openDatabase(dir)
  try {
    loadFiles(db, SOURCE, { zone: hostTimeZone(), now: NOW })
    const def = defined === null ? null : createPropertyDefinition({ db, requestOrgSync: () => {} }, defined, 'free', false).id
    return { texts: saved(db), def }
  } finally {
    db.close()
  }
}

const saved = (db: Database): WorkspaceTexts => {
  const { text, written } = renderWorkspace(db)
  return { text, trash: renderTrash(db, written).text }
}

/** `text` with the row's Properties outline naming `id` as Shelf, value Oak, as the other workspace wrote it. */
function withForeignField(text: string, id: string): string {
  const lines = text.split('\n')
  const idAt = lines.indexOf(`:ID: ${ROW}`)
  const end = lines.indexOf(':END:', idAt)
  const stars =
    /^(\*+) /u.exec(
      lines
        .slice(0, idAt)
        .reverse()
        .find((line) => /^\*+ /u.test(line)) ?? '',
    )?.[1] ?? '*'
  const s = `${stars}*`
  lines.splice(
    end + 1,
    0,
    `${s} Properties`,
    ':PROPERTIES:',
    ':KIND: properties',
    ':END:',
    `${s}* [[id:${id}][Shelf]]`,
    `${s}** Oak`,
    ':PROPERTIES:',
    `:ID: ${OAK}`,
    ':END:',
  )
  return lines.join('\n')
}

const loaded = (texts: WorkspaceTexts, dir: string): Database => {
  const db = openDatabase(dir)
  loadFiles(db, texts.text, { zone: hostTimeZone(), trash: texts.trash, now: NOW })
  return db
}

/** The row's fields: each one's name, definition and value. */
const fieldsOf = (db: Database) =>
  db
    .prepare(
      `SELECT bp.key, bp.property_id, COALESCE(b.content, v.value) FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
         LEFT JOIN blocks b ON b.id = v.ref_block_id WHERE bp.block_id = ? ORDER BY bp.key`,
    )
    .raw()
    .all(ROW) as Array<[string, string | null, string]>

function withRoot<T>(run: (root: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-foreign-field-'))
  try {
    return run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** The row's fields after a load of the moved-in file, and the file a write gives after. */
function loadMovedIn(defined: string | null, linked: (def: string | null) => string) {
  return withRoot((root) => {
    const { texts, def } = workspaceFiles(join(root, 'here'), defined)
    const db = loaded({ ...texts, text: withForeignField(texts.text, linked(def)) }, join(root, 'loaded'))
    try {
      return { def, fields: fieldsOf(db), written: renderWorkspace(db).text }
    } finally {
      db.close()
    }
  })
}

describe('a field another workspace defined, loaded from a file moved in (backlog #2368)', () => {
  it('lands in the property of its name here, and the file names that property', () => {
    const { def, fields, written } = loadMovedIn('Shelf', () => FOREIGN)
    expect(fields).toEqual([['Shelf', def, 'Oak']])
    expect(written).toContain(`[[id:${String(def)}][Shelf]]`)
    expect(written).not.toContain('prop@')
  })

  it('becomes a field of the row’s own under its name where no property has it, and the file keeps the name', () => {
    const { fields, written } = loadMovedIn(null, () => FOREIGN)
    expect(fields).toEqual([['Shelf', null, 'Oak']])
    expect(written).toMatch(/^\*+ Shelf$/mu)
    expect(written).not.toContain('prop@')
  })

  it('goes by its id where this workspace holds the definition under another name', () => {
    const { def, fields, written } = loadMovedIn('Bookcase', (id) => id ?? FOREIGN)
    expect(fields).toEqual([['Bookcase', def, 'Oak']])
    expect(written).toContain(`[[id:${String(def)}][Bookcase]]`)
    expect(written).not.toContain('prop@')
  })
})

/** What a reload by heading from `before` to `after` leaves apart from a full load of `after` ('' when they agree). */
function reloadApart(root: string, before: WorkspaceTexts, after: WorkspaceTexts): string {
  const kept = loaded(before, join(root, 'kept'))
  const fresh = loaded(after, join(root, 'fresh'))
  try {
    const done = reloadByHeading(kept, before, after, {
      syncTagTemplate: (db: Database, tag: string, at: number) => {
        syncTagTemplate({ db, requestOrgSync: () => {} }, tag, at)
      },
      now: NOW,
    })
    if (!done.ok) return `refused: ${done.reason}`
    expect(fieldsOf(kept)).toEqual(fieldsOf(fresh))
    expect(fieldsOf(kept).map(([key]) => key)).toEqual(['Shelf'])
    return graphDiff(graphOf(kept), graphOf(fresh))
  } finally {
    fresh.close()
    kept.close()
  }
}

describe('the same field reloaded from the file builds what a full load builds (backlog #2368)', () => {
  for (const defined of ['Shelf', null]) {
    it(`when the file moves in, ${defined === null ? 'with no property of its name here' : 'with a property of its name here'}`, () => {
      withRoot((root) => {
        const { texts } = workspaceFiles(join(root, 'here'), defined)
        expect(reloadApart(root, texts, { ...texts, text: withForeignField(texts.text, FOREIGN) })).toBe('')
      })
    })
  }

  it('when a property of its name is made here after the file moved in', () => {
    withRoot((root) => {
      const without = workspaceFiles(join(root, 'without'), null).texts
      const withShelf = workspaceFiles(join(root, 'with'), 'Shelf').texts
      const before = { ...without, text: withForeignField(without.text, FOREIGN) }
      const after = { ...withShelf, text: withForeignField(withShelf.text, FOREIGN) }
      expect(reloadApart(root, before, after)).toBe('')
    })
  })
})
