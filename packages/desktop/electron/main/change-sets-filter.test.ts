// A list's filter set, changed or cleared names the list in the change set's `filters` (backlog #1828,
// docs/plans/list-filter-chain.md): the `block_views` trigger sees every writer, so a window reads again every list it
// shows under that list, in one landing, and lets no row travel for it. A change of sort alone names no filter.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { NO_VIEW, present, type BlockView, type FilterNode } from '@aleph/shared'
import { HOME, SOURCE } from '../../test-support/writer-workspace.js'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { OrgWriter } from './org-sync/org-writer.js'
import { ChangeSets, type ChangeSetBody } from './change-sets.js'
import { TrashHeldWatch } from './services/trash-held.js'
import type { Ctx } from './services/context.js'
import { setBlockView } from './services/views.js'

let dir: string
let db: Database
let ctx: Ctx
let changes: ChangeSets
let log: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-change-sets-filter-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  const writer = new OrgWriter(db)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  log = join(dir, 'change-set-misses.log')
  changes = new ChangeSets(db, log)
  changes.install()
  ctx = {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
  }
})

afterEach(() => {
  changes.uninstall()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const misses = () => (existsSync(log) ? readFileSync(log, 'utf8') : '')
const drained = (): ChangeSetBody => present(changes.drain())
const filtered = (filter: FilterNode): BlockView => ({ ...NO_VIEW, where: { filter } })

describe('a change set names a list whose filter changed in `filters`', () => {
  it("names a list's first filter", () => {
    changes.drain()
    setBlockView(ctx, HOME, filtered({ kind: 'text', text: 'step' }))
    expect(drained().filters).toEqual([HOME])
    expect(misses()).toBe('')
  })

  it('names a changed criterion', () => {
    setBlockView(ctx, HOME, filtered({ kind: 'text', text: 'step' }))
    changes.drain()
    setBlockView(ctx, HOME, filtered({ kind: 'text', text: 'detail' }))
    expect(drained().filters).toEqual([HOME])
    expect(misses()).toBe('')
  })

  it('names a filter cleared', () => {
    setBlockView(ctx, HOME, filtered({ kind: 'text', text: 'step' }))
    changes.drain()
    setBlockView(ctx, HOME, NO_VIEW)
    expect(drained().filters).toEqual([HOME])
    expect(misses()).toBe('')
  })

  it('names no filter for a change of sort alone', () => {
    setBlockView(ctx, HOME, filtered({ kind: 'text', text: 'step' }))
    changes.drain()
    setBlockView(ctx, HOME, { ...filtered({ kind: 'text', text: 'step' }), sort: { by: 'text', propertyId: null, desc: false } })
    const body = drained()
    expect(body.filters).toBeUndefined()
    expect(body.lists).toContain(HOME)
    expect(misses()).toBe('')
  })
})
