// A code block's code holds no links (C3): the writer reads none there, and a
// load and a reload read none either (#1307). A link written inside one, to an
// id no heading holds (an empty day the files leave out, a block deleted for
// good), makes no row and files nothing in the Library, where the same link in
// a row's text makes a row named by its label.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, dayBlockId, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadBroadcast, loadFiles } from './load-files.js'
import { reloadByHeading } from './reload-plan.js'
import type { WorkspaceTexts } from './reload-types.js'
import { renderFolder } from './sync.js'
import { renderTrash } from './trash-render.js'
import { graphDiff, graphOf } from './test-support.js'

const NOW = Date.UTC(2026, 11, 3, 12)
const CODE = 'c0de0000-0000-4000-a000-000000000001'
const ROW = 'c0de0000-0000-4000-a000-000000000002'
/** An id no heading holds. */
const GONE = 'c0de0000-0000-4000-a000-0000000000ff'
const LINK = `[[id:${GONE}][a label]]`

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-12-01 Tue 10:00]\n${extra}:END:\n`
/** Home holding a code block of `code` and a row of `row`. */
const workspace = (code: string, row = 'A row'): string =>
  `* Root\n${drawer(ROOT_BLOCK_ID)}` +
  `** Home\n${drawer(HOME_BLOCK_ID)}` +
  `*** \n${drawer(CODE, ':KIND: code\n')}#+begin_src text\n${code}\n#+end_src\n` +
  `*** ${row}\n${drawer(ROW)}`

const dirs: string[] = []
const dbs: Database[] = []
afterEach(() => {
  for (const db of dbs.splice(0)) db.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function load(texts: WorkspaceTexts): Database {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-code-links-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  dbs.push(db)
  loadFiles(db, texts.text, { zone: hostTimeZone(), trash: texts.trash, now: NOW })
  return db
}

/** The files an index saves, joined, as a reload reads them. */
function saved(db: Database): WorkspaceTexts {
  const rendered = renderFolder(db)
  return { text: joinFolder(rendered.files).text, trash: renderTrash(db, rendered.written).text }
}

const contentOf = (db: Database, id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const inLibrary = (db: Database, id: string) =>
  db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, LIBRARY_BLOCK_ID) !== undefined

describe("a link inside a code block's code", () => {
  it('makes no row on a load, where the same link in a row makes one in the Library', () => {
    const inCode = load({ text: workspace(`see ${LINK}`), trash: '' })
    expect(contentOf(inCode, CODE)).toBe(`see ${LINK}`)
    expect(contentOf(inCode, GONE)).toBeUndefined()
    expect(inLibrary(inCode, GONE)).toBe(false)

    const inText = load({ text: workspace('no link', `see ${LINK}`), trash: '' })
    expect(contentOf(inText, GONE)).toBe('a label')
    expect(inLibrary(inText, GONE)).toBe(true)
  })

  it('to an empty day the files leave out makes no row named by its label', () => {
    const day = dayBlockId(2026, 10, 1)
    const db = load({ text: workspace(`[[id:${day}][Thursday, 1 October]]`), trash: '' })
    expect(contentOf(db, day)).toBeUndefined()
    expect(inLibrary(db, day)).toBe(false)
  })

  it('makes no row on a reload of the code edited outside Aleph, as a load of the same files makes none', () => {
    const before = saved(load({ text: workspace('no link'), trash: '' }))
    const after: WorkspaceTexts = { text: before.text.replace('\nno link\n', `\nsee ${LINK}\n`), trash: before.trash }
    expect(after.text).not.toBe(before.text)
    const kept = load(before)
    const fresh = load(after)
    expect(reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW }).ok).toBe(true)
    expect(contentOf(kept, CODE)).toBe(`see ${LINK}`)
    expect(contentOf(kept, GONE)).toBeUndefined()
    expect(graphDiff(graphOf(kept), graphOf(fresh))).toBe('')
  })
})
