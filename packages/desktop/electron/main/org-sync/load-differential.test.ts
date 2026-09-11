// A3 acceptance test for the read path: does the TypeScript fold produce the
// same database as the Rust, given the same org file?
//
// Row-by-row comparison on `id` is impossible by design. Plain blocks get a
// FRESH uuid on every load — that is the lazy-ID rule, not a defect — so the
// two implementations legitimately disagree on most identifiers. Instead the
// tree is canonicalised: walk placements from Root in position order, key
// every node by its PATH, and compare content, tags and properties at each
// path. That is implementation-independent and still catches any structural,
// ordering or property divergence.
//
// Fixtures come from packages/org/scripts/run-oracle.sh and are gitignored.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'

const FIXTURES = resolve(import.meta.dirname, '../../../../org/fixtures/oracle')
const REPO = resolve(import.meta.dirname, '../../../../..')
const ROOT_BLOCK_ID = '00000000-0000-0000-0000-000000000001'

interface TablesDump {
  blocks: Array<{ id: string; content: string; kind: string | null }>
  placements: Array<{ block_id: string; parent_id: string | null; position: string; is_reference: number }>
  block_tags: Array<{ block_id: string; tag: string }>
  block_properties: Array<{ id: string; block_id: string; key: string; source: string }>
  block_property_values: Array<{ property_id: string; value: string; position: number }>
  property_definitions: Array<{ id: string; type: string; multi: number }>
  tag_properties: Array<{ tag: string; property_id: string; position: number }>
}

interface Node {
  path: string
  content: string
  tags: string[]
  props: Array<[string, string[]]>
  isReference: boolean
}

/**
 * Walk the placement tree from Root and describe every node by its path rather
 * than its id, so two loads can be compared despite regenerated uuids.
 */
function canonicalise(t: TablesDump): Node[] {
  const contentById = new Map(t.blocks.map(b => [b.id, b.content]))
  const tagsById = new Map<string, string[]>()
  for (const r of t.block_tags) {
    const list = tagsById.get(r.block_id)
    if (list) list.push(r.tag)
    else tagsById.set(r.block_id, [r.tag])
  }
  const valuesByProp = new Map<string, Array<{ value: string; position: number }>>()
  for (const v of t.block_property_values) {
    const list = valuesByProp.get(v.property_id)
    if (list) list.push(v)
    else valuesByProp.set(v.property_id, [v])
  }
  const propsByBlock = new Map<string, Array<[string, string[]]>>()
  for (const p of t.block_properties) {
    const values = (valuesByProp.get(p.id) ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map(v => v.value)
    const list = propsByBlock.get(p.block_id)
    const entry: [string, string[]] = [p.key, values]
    if (list) list.push(entry)
    else propsByBlock.set(p.block_id, [entry])
  }

  const childrenOf = new Map<string, Array<{ block_id: string; position: string; is_reference: number }>>()
  for (const p of t.placements) {
    if (p.parent_id === null) continue
    const list = childrenOf.get(p.parent_id)
    if (list) list.push(p)
    else childrenOf.set(p.parent_id, [p])
  }
  // Byte order, matching SQLite's BINARY collation. localeCompare would
  // reorder siblings.
  for (const list of childrenOf.values()) {
    list.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
  }

  const out: Node[] = []
  const seen = new Set<string>()
  const walk = (blockId: string, path: string, isReference: boolean): void => {
    // Guard against a cycle introduced by a bad placement set.
    if (seen.has(path)) return
    seen.add(path)
    out.push({
      path,
      content: contentById.get(blockId) ?? '<missing>',
      tags: (tagsById.get(blockId) ?? []).slice().sort(),
      props: (propsByBlock.get(blockId) ?? [])
        .slice()
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      isReference,
    })
    const kids = childrenOf.get(blockId) ?? []
    kids.forEach((k, i) => walk(k.block_id, `${path}.${i}`, k.is_reference !== 0))
  }
  walk(ROOT_BLOCK_ID, '0', false)
  return out
}

function dumpTables(db: ReturnType<typeof openDatabase>): TablesDump {
  const q = <T>(sql: string): T[] => db.prepare(sql).all() as T[]
  return {
    blocks: q('SELECT id, content, kind FROM blocks'),
    placements: q('SELECT block_id, parent_id, position, is_reference FROM placements'),
    block_tags: q('SELECT block_id, tag FROM block_tags'),
    block_properties: q('SELECT id, block_id, key, source FROM block_properties'),
    block_property_values: q('SELECT property_id, value, position FROM block_property_values'),
    property_definitions: q('SELECT id, type, multi FROM property_definitions'),
    tag_properties: q('SELECT tag, property_id, position FROM tag_properties'),
  }
}

const cases = existsSync(FIXTURES)
  ? readdirSync(FIXTURES, { withFileTypes: true })
      .filter(e => e.isDirectory() && existsSync(resolve(FIXTURES, e.name, 'tables.json')))
      .map(e => e.name)
      .filter(name => existsSync(resolve(REPO, name)))
  : []

describe.skipIf(cases.length === 0)('org fold vs the Rust oracle', () => {
  for (const name of cases) {
    it(`${name}: the loaded tree matches structurally`, () => {
      const content = readFileSync(resolve(REPO, name), 'utf8')
      const expected = JSON.parse(
        readFileSync(resolve(FIXTURES, name, 'tables.json'), 'utf8'),
      ) as TablesDump

      const dir = mkdtempSync(join(tmpdir(), 'aleph-fold-'))
      let actual: TablesDump
      try {
        const db = openDatabase(dir)
        loadWorkspace(db, content)
        actual = dumpTables(db)
        db.close()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }

      const mine = canonicalise(actual)
      const theirs = canonicalise(expected)

      expect(mine.length, `${name}: node count`).toBe(theirs.length)
      expect(theirs.length).toBeGreaterThan(10)

      for (let i = 0; i < theirs.length; i++) {
        const a = mine[i]!
        const b = theirs[i]!
        expect(a.path, `${name} node ${i} path`).toBe(b.path)
        expect(a.content, `${name} at ${b.path} content`).toBe(b.content)
        expect(a.tags, `${name} at ${b.path} tags`).toEqual(b.tags)
        expect(a.props, `${name} at ${b.path} properties`).toEqual(b.props)
        expect(a.isReference, `${name} at ${b.path} is_reference`).toBe(b.isReference)
      }
    })

    it(`${name}: property definitions and tag bindings match`, () => {
      const content = readFileSync(resolve(REPO, name), 'utf8')
      const expected = JSON.parse(
        readFileSync(resolve(FIXTURES, name, 'tables.json'), 'utf8'),
      ) as TablesDump

      const dir = mkdtempSync(join(tmpdir(), 'aleph-defs-'))
      let actual: TablesDump
      try {
        const db = openDatabase(dir)
        loadWorkspace(db, content)
        actual = dumpTables(db)
        db.close()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }

      // Property definitions keep their ids (they are always drawer-backed),
      // so these compare directly.
      const key = (d: { id: string; type: string; multi: number }): string =>
        `${d.id}:${d.type}:${d.multi}`
      expect(actual.property_definitions.map(key).sort()).toEqual(
        expected.property_definitions.map(key).sort(),
      )

      const tk = (t: { tag: string; property_id: string; position: number }): string =>
        `${t.tag}:${t.property_id}:${t.position}`
      expect(actual.tag_properties.map(tk).sort()).toEqual(expected.tag_properties.map(tk).sort())
    })
  }
})
