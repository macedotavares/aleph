// "Find a node" in the Graph (EA14c, docs/plans/ea14-the-graph-at-a-million.md):
// the main process finds the kept graph's nodes by the one search rule, a
// block through the index and a node the Graph names otherwise by that name,
// and finds every node the window's rank over every label found.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { present, rankByWords, searchWords } from '@aleph/shared'
import { DAY, PERSON, SOURCE, STAMP } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { findGraphNodes } from './graph-find.js'
import { graphNames, settleGraph } from './graph-kept.js'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const SEEN = 'f1000000-0000-4000-a000-000000000001'
const LONG = 'f1000000-0000-4000-a000-000000000002'
const NAMED = 'f1000000-0000-4000-a000-000000000003'
const EMPTY = 'f1000000-0000-4000-a000-000000000004'
const DATED = 'f1000000-0000-4000-a000-000000000005'

// The writer's workspace, with a row linking to a day, one longer than a
// label shows, one with another name, an empty one and a date, each tagged
// or linking so the Graph draws it.
const ANA = h(3, 'Ana', PERSON)
if (!SOURCE.includes(ANA)) throw new Error("the writer's workspace no longer holds Ana as this test writes her")
const WORKSPACE = SOURCE.replace(
  ANA,
  ANA +
    h(3, `Seen on [[id:${DAY}][Wednesday, 30 September]]`, SEEN) +
    h(3, `A row whose words run on well past where a node's label stops, to end with zanzibar [[id:${PERSON}][Ana]]`, LONG) +
    h(3, `Met [[id:${PERSON}][Ana]]`, NAMED, ':ALIASES: Rendezvous\n') +
    h(3, ':task:', EMPTY) +
    h(3, '<2026-10-02 Fri>  :task:', DATED),
)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-graph-find-'))
  db = openDatabase(dir)
  loadWorkspace(db, WORKSPACE)
  ctx = { db, requestOrgSync: () => {} }
  settleGraph(db)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const found = (query: string) => findGraphNodes(ctx, query).ids

describe('findGraphNodes', () => {
  it('finds a block by its words, and a node the Graph names otherwise by that name', () => {
    expect(found('lunch')).toEqual(['fd000000-0000-4000-a000-000000000005'])
    // A day by its name, never by its heading's.
    expect(found('wednesday september')).toContain(DAY)
    expect(found('2026-09-30')).not.toContain(DAY)
    // A date by the name its cell shows.
    expect(found('october')).toEqual([DATED])
    expect(found('empty')).toEqual([EMPTY])
    expect(found('#task')).toContain('tag:task')
  })

  it("reads a row's words past where its label stops, and its other names", () => {
    expect(found('zanzibar')).toEqual([LONG])
    expect(found('rendezvous')).toEqual([NAMED])
  })

  it("finds a typo's neighbours when nothing matches, and nothing for nothing typed", () => {
    expect(found('lunhc')).toEqual(['fd000000-0000-4000-a000-000000000005'])
    expect(found('   ')).toEqual([])
  })

  it('answers by slot, each with its id, ascending', () => {
    const { slots, ids } = findGraphNodes(ctx, 'ana')
    expect(slots.length).toBeGreaterThan(1)
    expect([...slots].sort((a, b) => a - b)).toEqual(slots)
    const named = graphNames(ctx, slots)
    expect(named.ids).toEqual(ids)
  })

  it("finds every node the window's rank over every label found", () => {
    const rows = db.prepare('SELECT slot, id FROM graph_nodes ORDER BY slot').raw().all() as Array<[number, string]>
    const labels = graphNames(ctx, rows.map(([slot]) => slot)).labels
    const nodes = rows.map(([, id], i) => ({ id, name: id.startsWith('tag:') ? `${String(labels[i])} ${id.slice(4).replace(/_/g, ' ')}` : present(labels[i]) }))
    const queries = new Set<string>()
    for (const n of nodes) {
      for (const w of searchWords(n.name)) {
        queries.add(w)
        if (w.length > 3) queries.add(w.slice(0, 3))
      }
    }
    expect(queries.size).toBeGreaterThan(20)
    for (const query of queries) {
      const window = rankByWords(nodes, query, (n) => n.name, 0).map((r) => r.item.id)
      const main = new Set(found(query))
      for (const id of window) expect(main.has(id), `${query}: ${id}`).toBe(true)
    }
  })
})
