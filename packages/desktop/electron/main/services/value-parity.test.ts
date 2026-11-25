// A value's answers held to a row's (docs/plans/values-as-places.md): every
// reader that asks where a node stands, what holds it or what is under a
// node gives a node in a field the answer it gives a node in a row. One
// workspace, where each node in a field has a twin in a row; a group of
// cases a reader.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getRenderingCount } from './blocks.js'
import { liveAmong } from './library-filing.js'
import { buildAncestorPaths, getBlockAncestors, getBlockBreadcrumbs, getBlockReferences } from './placements.js'

const STAMP = '[2026-11-25 Wed 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
/** A node's Properties heading: its marker alone. */
const outline = (lvl: number) => `${'*'.repeat(lvl)} Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n`
/** A property heading, naming its definition, as the writer writes one. */
const property = (lvl: number, name: string, def: string) => `${'*'.repeat(lvl)} [[id:${def}][${name}]]\n`
/** A link line: a value whose node is written elsewhere. */
const line = (lvl: number, id: string, label: string) => `${'*'.repeat(lvl)} [[id:${id}][${label}]]\n`
const id = (n: number) => `0c000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const DEFINITIONS = '00000000-0000-0000-0000-000000000005'
/** A film. */
const F = id(1)
/** The typed value of its `summary`, a node with no row of its own. */
const V = id(2)
/** The row under that value. */
const VR = id(3)
/** A row of the film, V's twin. */
const R = id(4)
/** The row under it, VR's twin. */
const RR = id(5)
/** A play. */
const G = id(6)
/** The node made in the play's `motto`, which the film's `motto` holds too. */
const W = id(7)
/**
 * A node with a row of its own, picked as the film's `director`. Its row is
 * its Library entry: a row elsewhere beside the field would make it a clone,
 * which the Library files, and it would have two rows.
 */
const P = id(9)
/** The row under it. */
const PR = id(10)
/** The node the rows under V and under R both mention. */
const M = id(11)
const S = id(12)
const D = id(13)
const T = id(14)

const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'A film', F) +
  outline(4) +
  property(5, 'summary', S) +
  h(6, 'A slow first act', V) +
  h(7, `the kitchen scene with [[id:${M}][Mona Reis]]`, VR) +
  property(5, 'director', D) +
  line(6, P, 'Lena Varga') +
  property(5, 'motto', T) +
  line(6, W, 'Keep it short') +
  h(4, 'A row of notes', R) +
  h(5, `the garden scene with [[id:${M}][Mona Reis]]`, RR) +
  h(3, 'A play', G) +
  outline(4) +
  property(5, 'motto', T) +
  h(6, 'Keep it short', W) +
  h(3, 'Mona Reis', M) +
  h(2, 'Library', LIBRARY) +
  h(3, 'Lena Varga', P) +
  h(4, 'born in Faro', PR) +
  h(2, 'Properties', DEFINITIONS) +
  h(3, 'summary', S, ':TYPE: free\n') +
  h(3, 'director', D, ':TYPE: free\n') +
  h(3, 'motto', T, ':TYPE: free\n')

function withDb(fn: (ctx: Ctx, db: Database) => void, source = SOURCE): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-value-parity-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    fn({ db, requestOrgSync: () => {} } as Ctx, db)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const rowsOf = (db: Database, block: string) => db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(block) as number
const valuesOf = (db: Database, block: string) =>
  db.prepare('SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?').pluck().get(block) as number
const parentsOf = (db: Database, block: string) => db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(block) as string[]

describe('the workspace of the parity cases', () => {
  it('is what it says', () =>
    withDb((_ctx, db) => {
      expect([rowsOf(db, V), valuesOf(db, V)]).toEqual([0, 1])
      expect([rowsOf(db, W), valuesOf(db, W)]).toEqual([0, 2])
      expect([rowsOf(db, P), valuesOf(db, P)]).toEqual([1, 1])
      expect(parentsOf(db, P)).toEqual([LIBRARY])
      expect(parentsOf(db, PR)).toEqual([P])
      expect(parentsOf(db, VR)).toEqual([V])
      expect(parentsOf(db, RR)).toEqual([R])
    }))
})

describe('what held before the stage', () => {
  it('a value’s page opens under its holder', () =>
    withDb(ctx => {
      expect(getBlockBreadcrumbs(ctx, V).ancestors.at(-1)).toBe(F)
    }))

  it('a value, the row under it and a picked node are live', () =>
    withDb((_ctx, db) => {
      expect([...liveAmong(db, [V, VR, W, P])].sort()).toEqual([V, VR, W, P].sort())
    }))

  it('a node counts each field that holds it as a place', () =>
    withDb(ctx => {
      expect(getRenderingCount(ctx, P)).toBe(2)
      expect(getRenderingCount(ctx, W)).toBe(2)
    }))
})

describe('paths', () => {
  /** `path` with the value standing where its twin row stands. */
  const asRow = (path: readonly string[]) => path.map(block => (block === V ? R : block))

  it('the path above the row under a value runs through the value’s holder, as its twin’s runs through the row’s parent', () =>
    withDb(ctx => {
      const twin = getBlockAncestors(ctx, RR)
      expect(twin.slice(-2)).toEqual([F, R])
      expect(asRow(getBlockAncestors(ctx, VR))).toEqual(twin)
    }))

  it('the crumbs of the row under a value do too', () =>
    withDb(ctx => {
      const twin = getBlockBreadcrumbs(ctx, RR)
      expect(twin.ancestors.slice(-2)).toEqual([F, R])
      const crumbs = getBlockBreadcrumbs(ctx, VR)
      expect(asRow(crumbs.ancestors)).toEqual(twin.ancestors)
      expect(asRow(crumbs.ancestorEntries.map(entry => entry.blockId))).toEqual(twin.ancestorEntries.map(entry => entry.blockId))
      expect(crumbs.ancestorEntries.map(entry => entry.content).slice(-2)).toEqual(['A film', 'A slow first act'])
      expect(asRow(crumbs.solePlace ?? [])).toEqual(twin.solePlace)
    }))

  it('a listed entry’s path names the holder before the value, as it names the parent before the row', () =>
    withDb(ctx => {
      const paths = buildAncestorPaths(ctx, [V, R])
      const twin = paths.get(R)!.map(entry => entry.blockId)
      expect(twin.slice(-2)).toEqual([F, R])
      expect(asRow(paths.get(V)!.map(entry => entry.blockId))).toEqual(twin)
      expect(paths.get(V)!.map(entry => entry.content).slice(-2)).toEqual(['A film', 'A slow first act'])
    }))

  it('a node two fields hold takes its path through its first holder', () =>
    withDb(ctx => {
      expect(getBlockAncestors(ctx, W).at(-1)).toBe(F)
      expect(getBlockAncestors(ctx, W)).toEqual([...getBlockAncestors(ctx, F), F])
    }))

  it('a mention in the row under a value is listed as one in a row’s row is', () =>
    withDb(ctx => {
      const references = JSON.stringify(getBlockReferences(ctx, M, 50, 0, 50, 0, 50, 0, null))
      expect(references).toContain(RR)
      expect(references).toContain(VR)
      // Each entry's path: the film, then the value or the row.
      const mentions = getBlockReferences(ctx, M, 50, 0, 50, 0, 50, 0, null).mentionedIn
      const pathOf = (block: string) => mentions.find(entry => entry.block.id === block)!.ancestors.map(entry => entry.blockId)
      expect(pathOf(RR).slice(-2)).toEqual([F, R])
      expect(asRow(pathOf(VR))).toEqual(pathOf(RR))
    }))
})
