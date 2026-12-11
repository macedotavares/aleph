// The file nodes, kept (E106, migration v50,
// docs/plans/e105-e106-graph-send-and-file-nodes.md): `file_nodes` holds, for
// each block whose whole text is one file link and whose kind is null, its
// path and label. After each write of a walk it equals a whole read of the
// texts; a load of the walk's file fills it as the walk kept it, and so does
// the upgrade of an index made before it. The list of file nodes reads the
// table alone, in one statement, by id.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { escapeOrgLabel, unescapeOrgLabel } from '@aleph/shared'
import { HOME, SOURCE, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { openDatabase } from '../db/index.js'
import { v50 } from '../db/migrations/v50.js'
import { SOLE_FILE_LINK } from '../db/links.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { listFileNodes, relinkAsset } from './asset-links.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { pasteRows } from './paste-rows.js'
import { positionAfterLast } from './positions.js'
import { setBlockKind } from './search.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { emptyTrash } from './trash-view.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-file-nodes-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The index as a session holds it: the writer's triggers and the trash's watch. */
function session(): Ctx {
  const writer = new OrgWriter(db)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  return {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
  }
}

type Row = [id: string, path: string, label: string]

/** The file nodes read whole from the texts: a block with no kind whose trimmed text is one file link. */
function wholeRead(on: Database): Row[] {
  const out: Row[] = []
  for (const [id, content, kind] of on.prepare('SELECT id, content, kind FROM blocks ORDER BY id').raw().all() as Array<[string, string, string | null]>) {
    if (kind !== null) continue
    const m = SOLE_FILE_LINK.exec(content.trim())
    if (m !== null) out.push([id, m[1] ?? '', unescapeOrgLabel(m[2] ?? '')])
  }
  return out
}

const kept = (on: Database): Row[] => on.prepare('SELECT block_id, path, label FROM file_nodes ORDER BY block_id').raw().all() as Row[]

const trashed = (on: Database) => new Set(on.prepare('SELECT block_id FROM trash').pluck().all() as string[])

/** A place after Home's last row. */
const last = () => positionAfterLast(db, HOME)

const fileLink = (path: string, label: string) => `[[file:${path}][${escapeOrgLabel(label)}]]`

describe('the file nodes kept', () => {
  it('follow every write of a walk, and a load of its file fills the same', async () => {
    const ctx = session()
    const check = (step: string) => {
      expect({ step, rows: kept(db) }).toEqual({ step, rows: wholeRead(db) })
    }

    const made = createBlock(ctx, fileLink('assets/plan.png', 'plan.png'), null, HOME, last()).block.id
    check('a row made with a file link')
    expect(kept(db)).toContainEqual([made, 'assets/plan.png', 'plan.png'])
    updateBlock(ctx, made, 'Only words now', null)
    check('edited to plain text')
    updateBlock(ctx, made, fileLink('assets/plan.png', 'plan.png'), null)
    check('and back')
    updateBlock(ctx, made, fileLink('assets/other.pdf', 'other.pdf'), null)
    check('edited to another file')
    updateBlock(ctx, made, fileLink('assets/other.pdf', 'notes [[draft]]'), null)
    check('a label its escape changes')
    expect(kept(db)).toContainEqual([made, 'assets/other.pdf', 'notes [[draft]]'])
    setBlockKind(ctx, made, 'quote')
    check('its kind set to a quote')
    setBlockKind(ctx, made, null)
    check('and back')
    trashBlock(ctx, made)
    check('trashed')
    expect(listFileNodes(ctx).map((n) => n.id)).not.toContain(made)
    restoreBlock(ctx, made)
    check('restored')
    expect(listFileNodes(ctx).map((n) => n.id)).toContain(made)
    const words = createBlock(ctx, `See ${fileLink('assets/plan.png', 'plan.png')} for the plan`, null, HOME, last()).block.id
    check('a file link beside other words')
    expect(kept(db).map((r) => r[0])).not.toContain(words)
    const text = Array.from({ length: 50 }, (_, i) => fileLink(`assets/pasted-${String(i)}.png`, `pasted ${String(i)}`)).join('\n')
    pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: null, text })
    check('a paste of 50 rows holding file links')
    expect(kept(db).filter((r) => r[1].startsWith('assets/pasted-'))).toHaveLength(50)
    relinkAsset(ctx, 'assets/pasted-3.png', 'assets/renamed.png')
    check('a file renamed')
    expect(kept(db).map((r) => r[1])).toContain('assets/renamed.png')
    trashBlock(ctx, made)
    emptyTrash(ctx)
    check('deleted for good')
    expect(kept(db).map((r) => r[0])).not.toContain(made)

    // The writer's random walk, with the file nodes' own writes among its steps.
    const random = seeded(0xf11e)
    const { ops, at, pick, live } = walkOps(ctx, random)
    const files = () => kept(db).map((r) => r[0])
    ops.push(
      () => {
        createBlock(ctx, fileLink(`assets/walk-${String(at.n)}.png`, `walk ${String(at.n)}`), null, HOME, last())
      },
      () => {
        updateBlock(ctx, pick(live()), fileLink(`assets/edit-${String(at.n)}.pdf`, `edit [[${String(at.n)}]]`), null)
      },
      () => {
        updateBlock(ctx, pick(files()), `words ${String(at.n)}`, null)
      },
      () => {
        setBlockKind(ctx, pick(files()), random() < 0.5 ? 'quote' : null)
      },
      () => {
        trashBlock(ctx, pick(files()))
      },
      () => {
        relinkAsset(ctx, pick(kept(db))[1], `assets/moved-${String(at.n)}.png`)
      },
    )
    for (at.n = 0; at.n < 200; at.n++) {
      if (at.n % 50 === 0) await new Promise((resolve) => setImmediate(resolve))
      try {
        pick(ops)()
      } catch {
        // A refused operation changes nothing, or rolls back what it began.
      }
      check(`step ${String(at.n)}`)
    }

    const fresh = openDatabase(join(dir, 'fresh'))
    try {
      loadWorkspace(fresh, renderWorkspace(db).text)
      const out = trashed(db)
      expect(kept(fresh)).toEqual(kept(db).filter((r) => !out.has(r[0])))
      expect(kept(fresh)).toEqual(wholeRead(fresh))
    } finally {
      fresh.close()
    }
  }, 120_000)

  it('the list reads the table, the trash left out, by id', () => {
    const ctx = session()
    const ids = ['b', 'a', 'c'].map((name) => createBlock(ctx, fileLink(`assets/${name}.png`, name), null, HOME, last()).block.id)
    trashBlock(ctx, ids[2] ?? '')
    const out = trashed(db)
    expect(listFileNodes(ctx).map((n) => [n.id, n.path, n.label])).toEqual(wholeRead(db).filter((r) => !out.has(r[0])))
  })

  it('the list is one read of the table, and reads no block row', () => {
    const ctx = session()
    for (const name of ['a', 'b']) createBlock(ctx, fileLink(`assets/${name}.png`, name), null, HOME, last())
    const whole = wholeRead(db)
    type Call = (...args: unknown[]) => unknown
    const proto = Object.getPrototypeOf(db.prepare('SELECT 1')) as Record<'run' | 'get' | 'all' | 'iterate', Call>
    const originals = { run: proto.run, get: proto.get, all: proto.all, iterate: proto.iterate }
    const ran: string[] = []
    for (const [name, original] of Object.entries(originals) as Array<[keyof typeof originals, Call]>) {
      proto[name] = function (this: { source: string }, ...args: unknown[]) {
        ran.push(this.source)
        return original.apply(this, args)
      }
    }
    try {
      expect(listFileNodes(ctx).map((n) => [n.id, n.path, n.label])).toEqual(whole)
    } finally {
      Object.assign(proto, originals)
    }
    expect(ran).toHaveLength(1)
    expect(ran.filter((sql) => /\bblocks\b/u.test(sql))).toEqual([])
  })

  it('an index made before it fills it at the upgrade', () => {
    db.exec(`
      DROP TRIGGER block_links_file_node_insert;
      DROP TRIGGER block_links_file_node_update;
      DROP TRIGGER block_links_file_node_delete;
      DROP TABLE file_nodes;
    `)
    const put = db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)')
    put.run('file-a', fileLink('assets/a.png', 'a [[one]]'))
    put.run('file-b', fileLink('assets/b.pdf', 'b'))
    put.run('words', `Not alone: ${fileLink('assets/c.png', 'c')}`)
    // v50 run on the index, as the open that finds version 49 runs it. Rewinding
    // `user_version` would run every later migration again, and a migration runs once
    // (v52 turns two views into tables), so the migration is run alone, as
    // `db/kept-fills.test.ts` runs the other fills.
    db.transaction(() => {
      v50(db)
    })()
    expect(kept(db)).toEqual([
      ['file-a', 'assets/a.png', 'a [[one]]'],
      ['file-b', 'assets/b.pdf', 'b'],
    ])
    expect(kept(db)).toEqual(wholeRead(db))
  })
})

// The writer's fixed cases (audit W17): after each step of each case, the file nodes kept equal the texts read whole.
describe('the file nodes kept, over the writer’s cases', () => {
  it.each(SCENARIOS)('follow %s', (_name, run) => {
    const ctx = session()
    run(ctx, (step) => {
      expect({ step, rows: kept(db) }).toEqual({ step, rows: wholeRead(db) })
    })
  })
})
