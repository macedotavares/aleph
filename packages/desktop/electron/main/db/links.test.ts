// The links every text holds (EA5, docs/plans/ea5-statements-that-read-what-they-need.md):
// what a text's links are, and the table the index's triggers keep of them
// through every write to a text, a value and a search node's query.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from './index.js'
import { linkRows } from '../../../test-support/link-rows.js'
import { loadWorkspace } from '../org-sync/load.js'
import { queryTargets, textLinks } from './links.js'

const A = 'aa000000-0000-4000-a000-00000000000a'
const B = 'aa000000-0000-4000-a000-00000000000b'

describe("a text's links", () => {
  it('reads each kind once, up to the first bracket, and marks the one a text is whole', () => {
    expect(textLinks('Plain text')).toEqual([])
    expect(textLinks(`Met [[id:${A}][Ana]] and [[id:${B}]] and [[id:${A}][her]] again`)).toEqual([
      ['id', A, 0],
      ['id', B, 0],
    ])
    expect(textLinks(`[[id:${A}][Ana]]`)).toEqual([['id', A, 1]])
    expect(textLinks(`  [[ref:${A}][Ana]]  `)).toEqual([['ref', A, 1]])
    expect(textLinks(`[[file:assets/paper.pdf][paper.pdf]]`)).toEqual([['file', 'assets/paper.pdf', 1]])
    expect(textLinks(`See [[file:assets/paper.pdf][paper.pdf]]`)).toEqual([['file', 'assets/paper.pdf', 0]])
    // An unclosed link names nothing.
    expect(textLinks('[[id:half')).toEqual([])
  })

  it("a query names every string in it", () => {
    expect(queryTargets(JSON.stringify({ op: 'all', clauses: [{ kind: 'relation', node: A }, { kind: 'text', text: 'word' }] })).sort()).toEqual(
      [A, 'all', 'relation', 'text', 'word'].sort(),
    )
    expect(queryTargets('not json')).toEqual([])
  })
})

describe('the links table', () => {
  it('follows every write to a text, a value and a query', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-links-'))
    const db = openDatabase(dir)
    try {
      const now = Date.now()
      const block = db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, ?, ?)')
      block.run(A, 'Ana', now, now)
      block.run(B, `Lunch with [[id:${A}][Ana]]`, now, now)
      expect(db.prepare("SELECT source_id FROM block_links WHERE target = ? AND kind = 'id'").pluck().all(A)).toEqual([B])
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Lunch alone', B)
      expect(db.prepare('SELECT COUNT(*) FROM block_links WHERE target = ?').pluck().get(A)).toBe(0)
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`[[id:${A}][Ana]]`, B)
      expect(db.prepare('SELECT sole FROM block_links WHERE target = ? AND source_id = ?').pluck().get(A, B)).toBe(1)

      db.prepare("INSERT INTO block_properties (id, block_id, key, value, source, created_at, updated_at) VALUES ('p1', ?, 'paper', '', 'adhoc', ?, ?)").run(A, now, now)
      db.prepare("INSERT INTO block_property_values (id, property_id, value, created_at, updated_at) VALUES ('v1', 'p1', ?, ?, ?)").run('[[file:assets/a.pdf][a.pdf]]', now, now)
      expect(db.prepare("SELECT source_kind || ' ' || source_id FROM block_links WHERE kind = 'file'").pluck().all()).toEqual(['value v1'])

      db.prepare('INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, ?)').run(B, JSON.stringify({ node: A }), now)
      expect(db.prepare("SELECT source_id FROM block_links WHERE target = ? AND kind = 'query'").pluck().all(A)).toEqual([B])

      let rows = linkRows(db)
      expect(rows.table).toEqual(rows.texts)
      // Gone with what held them.
      db.prepare('DELETE FROM block_property_values WHERE id = ?').run('v1')
      db.prepare('DELETE FROM blocks WHERE id = ?').run(B)
      rows = linkRows(db)
      expect(rows.table).toEqual(rows.texts)
      expect(rows.table).toEqual([])
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('is filled by a load once its rows are in, with the triggers as they were', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-links-'))
    const db = openDatabase(dir)
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-23 Fri 09:00]\n${extra}:END:\n`
    const triggers = () => db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'block_links_*' ORDER BY name").pluck().all()
    try {
      const before = triggers()
      expect(before.length).toBeGreaterThan(0)
      const text = [
        `* Ana\n${drawer(A)}`,
        `* Lunch with [[id:${A}][Ana]]\n${drawer(B, `:met: at noon with [[id:${A}][Ana]]\n`)}`,
        `* [[file:assets/a.pdf][a.pdf]]\n${drawer('aa000000-0000-4000-a000-00000000000c')}`,
      ].join('')
      // Twice: a reload loads over the index the first load filled.
      for (let i = 0; i < 2; i++) {
        loadWorkspace(db, text)
        const rows = linkRows(db)
        expect(rows.table).toEqual(rows.texts)
        // B's text, and the block its field's value became, holding its link.
        expect(rows.table.filter((r) => r.startsWith('block ') && r.includes(` id ${A} `))).toHaveLength(2)
        expect(triggers()).toEqual(before)
      }
      // The triggers keep the table after the load.
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Lunch alone', B)
      const rows = linkRows(db)
      expect(rows.table).toEqual(rows.texts)
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
