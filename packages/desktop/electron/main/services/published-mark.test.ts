// The published mark (docs/plans/n4-publish.md, 4.3 and step 4): `:PUBLISHED:`
// read into `blocks.published` and written back by a save, a value that is no
// domain kept in the file and drawing no mark, set and taken away by the
// service on the nodes that can be published, listed from the index of the
// marked rows alone, and taken by a second computer from the document.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { partialIndexes, planOf, wholeScans } from '../db/whole-scans.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { DAY, FIELDS, HOME, MONTH, OPTIONS, PROJECT, ROOT, SOURCE, STATUS, STEP, TASK, YEAR } from '../../../test-support/writer-workspace.js'
import { settled, withDevices } from '../../../test-support/devices.js'
import { counted } from '../../../test-support/counted.js'
import type { Ctx } from './context.js'
import { getBlock } from './block-reads.js'
import { trashBlock } from './trash.js'
import { publishable, publishedDomain, publishedRoots, setPublished } from './published-mark.js'
import { duplicateRows } from './paste-rows.js'

const STAMP = '[2026-12-25 Fri 09:00]'
const PAGE = 'ab000000-0000-4000-a000-000000000001'
const PLAIN = 'ab000000-0000-4000-a000-000000000002'
const ODD = 'ab000000-0000-4000-a000-000000000003'

const heading = (stars: string, text: string, id: string, keys = '') => `${stars} ${text}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${keys}:END:\n`

// A page published from another app's import, a plain row, and a row whose mark was typed by hand as no domain.
const MARKED =
  heading('*', 'Root', '00000000-0000-0000-0000-000000000001') +
  heading('**', 'Library', '00000000-0000-0000-0000-000000000002') +
  heading('***', 'Walking routes', PAGE, ':ORIGIN: mcp Notes app\n:CHANGED_BY: Notes app\n:PUBLISHED: pub.alephweb.org\n') +
  heading('***', 'Spare batteries', PLAIN) +
  heading('***', 'A draft', ODD, ':PUBLISHED: my own site, someday\n')

/** `fn` on an index loaded from `source`, with a count of the saves it asked for. */
function withCtx<T>(source: string, fn: (ctx: Ctx, db: Database, saves: { asked: number }) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-published-mark-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      const saves = { asked: 0 }
      const requestOrgSync = (): void => {
        saves.asked++
      }
      return fn({ db, requestOrgSync }, db, saves)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The drawer of the heading holding `id`, in `text`. */
function drawerOf(text: string, id: string): string {
  const at = text.indexOf(`:ID: ${id}\n`)
  if (at < 0) throw new Error(`no ${id} in\n${text}`)
  return text.slice(text.lastIndexOf(':PROPERTIES:\n', at), text.indexOf(':END:\n', at))
}

const column = (db: Database, id: string) => db.prepare('SELECT published FROM blocks WHERE id = ?').pluck().get(id) as string | null
const edited = (db: Database, id: string) => db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(id) as number

describe('the published mark in the file', () => {
  it('loads :PUBLISHED: pub.alephweb.org, saves it after :CHANGED_BY:, and loads again to the same text', () => {
    const saved = withCtx(MARKED, (ctx, db) => {
      expect(column(db, PAGE)).toBe('pub.alephweb.org')
      expect(getBlock(ctx, PAGE).published).toBe('pub.alephweb.org')
      expect(getBlock(ctx, PLAIN).published).toBeUndefined()
      return serializeWorkspace(db)
    })
    expect(drawerOf(saved, PAGE)).toContain(':CHANGED_BY: Notes app\n:PUBLISHED: pub.alephweb.org\n')
    expect(drawerOf(saved, PLAIN)).not.toContain(':PUBLISHED:')
    expect(withCtx(saved, (_ctx, db) => serializeWorkspace(db))).toBe(saved)
  })

  it('keeps a value that is no domain in the index and the file, and draws no mark from it', () => {
    withCtx(MARKED, (ctx, db) => {
      expect(column(db, ODD)).toBe('my own site, someday')
      expect(getBlock(ctx, ODD).published).toBeUndefined()
      expect(publishedRoots(db).map((r) => r.id)).toEqual([PAGE])
      expect(drawerOf(serializeWorkspace(db), ODD)).toContain(':PUBLISHED: my own site, someday\n')
    })
  })

  it('names a domain by N3’s rule, with its port, and nothing else', () => {
    expect(publishedDomain('pub.alephweb.org')).toBe('pub.alephweb.org')
    expect(publishedDomain('localhost:3001')).toBe('localhost:3001')
    for (const text of [null, '', 'Pub.alephweb.org', 'https://pub.alephweb.org', 'pub.alephweb.org/', 'my own site'])
      expect(publishedDomain(text), String(text)).toBeNull()
  })
})

describe('setting the published mark', () => {
  it('writes it to the drawer and takes it away, leaving the edited time alone', () => {
    withCtx(SOURCE, (ctx, db, saves) => {
      const before = edited(db, PROJECT)
      setPublished(ctx, PROJECT, 'pub.alephweb.org')
      expect(column(db, PROJECT)).toBe('pub.alephweb.org')
      expect(drawerOf(serializeWorkspace(db), PROJECT)).toContain(':PUBLISHED: pub.alephweb.org\n')
      expect(saves.asked).toBe(1)
      // The same mark again changes nothing, and asks for no save.
      setPublished(ctx, PROJECT, 'pub.alephweb.org')
      expect(saves.asked).toBe(1)
      setPublished(ctx, PROJECT, 'localhost:3001')
      expect(drawerOf(serializeWorkspace(db), PROJECT)).toContain(':PUBLISHED: localhost:3001\n')
      setPublished(ctx, PROJECT, null)
      expect(column(db, PROJECT)).toBeNull()
      expect(drawerOf(serializeWorkspace(db), PROJECT)).not.toContain(':PUBLISHED:')
      expect(saves.asked).toBe(3)
      expect(edited(db, PROJECT)).toBe(before)
    })
  })

  it('refuses a tag’s block, a field, a container, an anchor and a node in the Trash, and takes a mark off one in the Trash', () => {
    withCtx(SOURCE, (ctx, db) => {
      for (const id of [TASK, STATUS, FIELDS, OPTIONS, ROOT, HOME]) {
        expect(publishable(db, id), id).toBe(false)
        expect(() => {
          setPublished(ctx, id, 'pub.alephweb.org')
        }, id).toThrow(/can’t be published/)
        expect(column(db, id), id).toBeNull()
      }
      setPublished(ctx, STEP, 'pub.alephweb.org')
      trashBlock(ctx, STEP)
      expect(publishable(db, STEP)).toBe(false)
      expect(() => {
        setPublished(ctx, STEP, 'localhost:3001')
      }).toThrow(/can’t be published/)
      // Unpublish takes a deleted node down too, so its mark comes off.
      setPublished(ctx, STEP, null)
      expect(column(db, STEP)).toBeNull()
    })
  })

  it('**leaves someone else’s shared node, and every row of it, to its owner**', () => {
    withCtx(SOURCE, (ctx, db) => {
      for (const id of [PROJECT, STEP]) db.prepare('INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?)').run(id, PROJECT)
      db.prepare("INSERT INTO shared_nodes (node_id, state) VALUES (?, 'open')").run(PROJECT)
      expect([PROJECT, STEP].map((id) => publishable(db, id))).toEqual([true, true])
      db.prepare("UPDATE shared_nodes SET state = 'theirs'").run()
      expect([PROJECT, STEP].map((id) => publishable(db, id))).toEqual([false, false])
      expect(() => {
        setPublished(ctx, PROJECT, 'pub.alephweb.org')
      }).toThrow(/can’t be published/)
    })
  })

  it('lets a year, a month and a day take one, and refuses an id N2’s rule refuses, a missing node and a text that is no domain', () => {
    withCtx(SOURCE, (ctx, db) => {
      for (const id of [YEAR, MONTH, DAY, PROJECT]) expect(publishable(db, id), id).toBe(true)
      db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)').run('a b', 'An odd id')
      expect(publishable(db, 'a b')).toBe(false)
      expect(() => {
        setPublished(ctx, 'ab000000-0000-4000-a000-0000000000ff', 'pub.alephweb.org')
      }).toThrow(/ab000000/)
      for (const text of ['Pub.alephweb.org', 'https://pub.alephweb.org']) {
        expect(() => {
          setPublished(ctx, PROJECT, text)
        }, text).toThrow(/domain/)
      }
      expect(column(db, PROJECT)).toBeNull()
    })
  })
})

describe('the published nodes', () => {
  it('are listed with their domain and whether each is in the Trash, from the index of the marked rows alone', () => {
    withCtx(SOURCE, (ctx, db) => {
      setPublished(ctx, PROJECT, 'pub.alephweb.org')
      setPublished(ctx, DAY, 'localhost:3001')
      setPublished(ctx, STEP, 'pub.alephweb.org')
      trashBlock(ctx, STEP)
      const { result, sources } = counted(db, () => publishedRoots(db))
      expect(result).toEqual(
        [
          { id: DAY, domain: 'localhost:3001', trashed: false },
          { id: PROJECT, domain: 'pub.alephweb.org', trashed: false },
          { id: STEP, domain: 'pub.alephweb.org', trashed: true },
        ].sort((x, y) => (x.id < y.id ? -1 : 1)),
      )
      // Read at every open: a scan of `blocks` whole would grow with the workspace.
      const list = sources.filter((sql) => sql.includes('published IS NOT NULL'))
      expect(list).toHaveLength(1)
      const sql = list[0] ?? ''
      const plan = planOf(db, sql, [])
      expect(plan.join('\n')).toContain('idx_blocks_published')
      expect(wholeScans(sql, plan, partialIndexes(db))).toEqual([])
    })
  })
})

describe('the published mark on a second computer', () => {
  it('reaches the other computer’s index through the document, and so does its taking away', async () => {
    await withDevices((a, b) => {
      setPublished(a.ctx, PROJECT, 'pub.alephweb.org')
      settled(a)
      b.doc.take()
      b.doc.settle()
      expect(column(b.ctx.db, PROJECT)).toBe('pub.alephweb.org')
      expect(getBlock(b.ctx, PROJECT).published).toBe('pub.alephweb.org')
      expect(edited(b.ctx.db, PROJECT)).toBe(edited(a.ctx.db, PROJECT))
      setPublished(a.ctx, PROJECT, null)
      settled(a)
      b.doc.take()
      b.doc.settle()
      expect(column(b.ctx.db, PROJECT)).toBeNull()
    })
  })
})

describe('a copy of a published node', () => {
  it('carries no mark: a Duplicate makes a node with an id the instance never held', () => {
    withCtx(SOURCE, (ctx, db) => {
      setPublished(ctx, STEP, 'pub.alephweb.org')
      const placementId = db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(STEP) as string
      const copy = duplicateRows(ctx, { rows: [{ placementId, blockId: STEP }] }).rows[0]?.blockId ?? ''
      expect(copy).not.toBe('')
      expect(column(db, copy)).toBeNull()
      expect(drawerOf(serializeWorkspace(db), copy)).not.toContain(':PUBLISHED:')
      expect(column(db, STEP)).toBe('pub.alephweb.org')
    })
  })
})
