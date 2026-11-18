// Ported from the `#[cfg(test)]` modules in
// src-tauri/src/commands/blocks.rs: `rewrite_filter_field_tests`,
// `splice_first_whole_word_tests` and `property_value_suggestions_tests`.
// The assertions and fixtures are reproduced as written.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import type { Ctx } from './context.js'
import { registerSearchFunctions } from '../db/search-words.js'
import {
  propertyValueSuggestions,
  reorderPropertyValues,
  rewriteFilterField,
  spliceFirstWholeWord,
} from './blocks.js'

describe('rewriteFilterField', () => {
  it('rewrites a property key node', () => {
    const v: unknown = JSON.parse(
      '{"kind":"property","key":"RATING","op":"gte","values":[]}',
    )
    expect(rewriteFilterField(v, 'property', 'key', 'RATING', 'Score')).toBe(true)
    expect((v as Record<string, unknown>)['key']).toBe('Score')
  })

  it('leaves legacy uuid property nodes untouched', () => {
    // Queries written before the key migration name the definition by
    // UUID. A rename must not disturb them — they resolve by id.
    const json =
      '{"kind":"property","propertyId":"a1000000-0000-4000-a000-000000000005","op":"gte","values":[]}'
    const v: unknown = JSON.parse(json)
    expect(rewriteFilterField(v, 'property', 'key', 'RATING', 'Score')).toBe(false)
    expect((v as Record<string, unknown>)['propertyId']).toBe(
      'a1000000-0000-4000-a000-000000000005',
    )
  })

  it('property rename does not touch a same-named tag', () => {
    // A tag and a property can share a name; renaming one must not
    // rewrite the other.
    const v: unknown = JSON.parse(
      '{"kind":"all","children":[{"kind":"tag","tag":"status"},{"kind":"property","key":"status","op":"exists","values":[]}]}',
    )
    expect(rewriteFilterField(v, 'property', 'key', 'status', 'state')).toBe(true)
    const children = (v as { children: Array<Record<string, unknown>> }).children
    expect(children[0]?.['tag']).toBe('status')
    expect(children[1]?.['key']).toBe('state')
  })

  it('rewrites a top-level tag node', () => {
    const v: unknown = JSON.parse('{"kind":"tag","tag":"old"}')
    expect(rewriteFilterField(v, 'tag', 'tag', 'old', 'new')).toBe(true)
    expect((v as Record<string, unknown>)['tag']).toBe('new')
  })

  it('leaves unrelated tag nodes untouched', () => {
    const v: unknown = JSON.parse('{"kind":"tag","tag":"other"}')
    expect(rewriteFilterField(v, 'tag', 'tag', 'old', 'new')).toBe(false)
    expect((v as Record<string, unknown>)['tag']).toBe('other')
  })

  it('rewrites nested in an all group', () => {
    const v: unknown = JSON.parse(
      '{"kind":"all","children":[{"kind":"tag","tag":"old"},{"kind":"tag","tag":"keep"}]}',
    )
    expect(rewriteFilterField(v, 'tag', 'tag', 'old', 'new')).toBe(true)
    const children = (v as { children: Array<Record<string, unknown>> }).children
    expect(children[0]?.['tag']).toBe('new')
    expect(children[1]?.['tag']).toBe('keep')
  })

  it('does not touch property tag-field lookalikes', () => {
    // A `kind: "property"` node may legitimately have a `tag`-named
    // sub-key in some user-authored shape. Only `kind == "tag"` is
    // rewritten.
    const v: unknown = JSON.parse(
      '{"kind":"property","propertyId":"x","tag":"old","values":[]}',
    )
    expect(rewriteFilterField(v, 'tag', 'tag', 'old', 'new')).toBe(false)
    expect((v as Record<string, unknown>)['tag']).toBe('old')
  })
})

describe('spliceFirstWholeWord', () => {
  it('replaces the first whole-word match', () => {
    const out = spliceFirstWholeWord("I love Calvino's work", 'Calvino', 'abc-123')
    expect(out).toBe("I love [[id:abc-123][Calvino]]'s work")
  })

  it('case-insensitive match preserves original casing', () => {
    const out = spliceFirstWholeWord('Reading CALVINO today', 'calvino', 'abc-123')
    expect(out).toBe('Reading [[id:abc-123][CALVINO]] today')
  })

  it('skips an existing link with the same target', () => {
    const s = 'before [[id:abc-123][Calvino]] middle Calvino after'
    const out = spliceFirstWholeWord(s, 'Calvino', 'abc-123')
    expect(out).toBe(
      'before [[id:abc-123][Calvino]] middle [[id:abc-123][Calvino]] after',
    )
  })

  it('ignores a substring match', () => {
    // "calv" appears inside "Calvino" but is not a whole word — no match.
    expect(spliceFirstWholeWord('I love Calvino', 'calv', 'abc-123')).toBeNull()
  })

  it('returns null when there is no match', () => {
    expect(spliceFirstWholeWord('nothing here', 'Calvino', 'abc-123')).toBeNull()
  })

  it('handles multibyte text safely', () => {
    // The Portuguese "não" contains a character outside ASCII. The matcher
    // must walk character boundaries, and the surrounding text must survive
    // the splice intact.
    const s = 'e se eu falar sobre o marcus rivera mas não linkar?'
    const out = spliceFirstWholeWord(s, 'marcus rivera', 'abc-123')
    expect(out).not.toBeNull()
    expect(out).toContain('[[id:abc-123][marcus rivera]]')
    expect(out).toContain('não') // surrounding text preserved
  })

  it('matches a multi-word label', () => {
    const out = spliceFirstWholeWord('hello marcus rivera!', 'marcus rivera', 'id-1')
    expect(out).toBe('hello [[id:id-1][marcus rivera]]!')
  })
})

describe('propertyValueSuggestions', () => {
  let db: Db | null = null

  afterEach(() => {
    db?.close()
    db = null
  })

  /**
   * The Rust fixture built its own minimal tables on an in-memory
   * connection rather than the migrated schema. Kept that way deliberately:
   * the real schema's UNIQUE (property_id, position) index would reject the
   * fixtures that put two values at position 0 on the same property, and
   * rewriting them to dodge it would no longer be the same test.
   */
  function seedDb(): Db {
    const conn = new Database(':memory:')
    conn.exec(
      `CREATE TABLE blocks (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL DEFAULT '',
                type TEXT,
                kind TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE block_properties (
                id TEXT PRIMARY KEY,
                block_id TEXT NOT NULL,
                key TEXT NOT NULL,
                property_id TEXT,
                value TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE block_property_values (
                id TEXT PRIMARY KEY,
                property_id TEXT NOT NULL,
                value TEXT NOT NULL DEFAULT '',
                ref_block_id TEXT,
                position INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE trash (
                block_id TEXT PRIMARY KEY,
                trashed_at INTEGER NOT NULL
             );
             CREATE TABLE placements (
                id TEXT PRIMARY KEY,
                block_id TEXT NOT NULL,
                parent_id TEXT,
                position TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL DEFAULT 0
             );`,
    )
    // The one full-text index (S5), kept as the index's triggers keep it.
    registerSearchFunctions(conn)
    conn.exec(`
      CREATE VIRTUAL TABLE search_words USING fts5(text, names, note, content = '', contentless_delete = 1,
        tokenize = 'unicode61 remove_diacritics 0', prefix = '1 2');
      CREATE TRIGGER search_words_insert AFTER INSERT ON blocks BEGIN
        INSERT INTO search_words (rowid, text, names, note) VALUES (new.rowid, aleph_search_text(new.content, new.kind), '', '');
      END;`)
    return conn
  }

  function ctxFor(conn: Db): Ctx {
    return { db: conn, requestOrgSync: () => {} }
  }

  function addBlock(conn: Db, id: string, content: string, updatedAt: number): void {
    conn
      .prepare(
        'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
      )
      .run(id, content, updatedAt, updatedAt)
  }

  function addBlockProperty(
    conn: Db,
    id: string,
    blockId: string,
    propertyDefId: string,
  ): void {
    conn
      .prepare(
        `INSERT INTO block_properties (id, block_id, key, property_id, value, source, created_at, updated_at)
             VALUES (?, ?, 'author', ?, '', 'tag', 0, 0)`,
      )
      .run(id, blockId, propertyDefId)
  }

  function addPropertyValue(
    conn: Db,
    id: string,
    propertyId: string,
    refBlockId: string,
  ): void {
    conn
      .prepare(
        `INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at)
             VALUES (?, ?, '', ?, 0, 0, 0)`,
      )
      .run(id, propertyId, refBlockId)
  }

  it("returns other holders' values for the same property def", () => {
    db = seedDb()
    // Two property holders share property def "author".
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'holder-b', 'Book B', 0)
    // Value blocks (refs).
    addBlock(db, 'calvino', 'Italo Calvino', 100)
    addBlock(db, 'borges', 'Jorge Luis Borges', 200)

    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addBlockProperty(db, 'bp-b', 'holder-b', 'prop-author')

    addPropertyValue(db, 'v-a', 'bp-a', 'calvino')
    addPropertyValue(db, 'v-b', 'bp-b', 'borges')

    // Editing holder-a's slot (currently bound to "calvino"): suggestion
    // should surface "borges" (used by holder-b for the same prop def).
    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', 'calvino')
    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe('borges')
  })

  it('excludes self via excludeBlockId', () => {
    db = seedDb()
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'calvino', 'Italo Calvino', 100)
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addPropertyValue(db, 'v-a', 'bp-a', 'calvino')

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', 'calvino')
    expect(results).toHaveLength(0)
  })

  it('excludes trashed blocks', () => {
    db = seedDb()
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'calvino', 'Italo Calvino', 100)
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addPropertyValue(db, 'v-a', 'bp-a', 'calvino')
    db.exec("INSERT INTO trash (block_id, trashed_at) VALUES ('calvino', 0)")

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', null)
    expect(results).toHaveLength(0)
  })

  it('filters by the search rule: the beginnings of words, case aside', () => {
    db = seedDb()
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'calvino', 'Italo Calvino', 100)
    addBlock(db, 'borges', 'Jorge Luis Borges', 200)
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addPropertyValue(db, 'v-a', 'bp-a', 'calvino')
    addPropertyValue(db, 'v-b', 'bp-a', 'borges')

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', 'ITA', null)
    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe('calvino')
    expect(propertyValueSuggestions(ctxFor(db), 'prop-author', 'calv ital', null).map((b) => b.id)).toEqual(['calvino'])
    expect(propertyValueSuggestions(ctxFor(db), 'prop-author', 'alvino', null)).toEqual([])
  })

  it('excludes empty orphans', () => {
    db = seedDb()
    // Freshly-created value slot's orphan has empty content — must not be suggested.
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'empty', '', 100)
    addBlock(db, 'calvino', 'Italo Calvino', 200)
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addPropertyValue(db, 'v-empty', 'bp-a', 'empty')
    addPropertyValue(db, 'v-cal', 'bp-a', 'calvino')

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', null)
    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe('calvino')
  })

  it('does not cross property definitions', () => {
    db = seedDb()
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'holder-b', 'Person B', 0)
    addBlock(db, 'calvino', 'Italo Calvino', 100)
    addBlock(db, 'acme', 'Acme', 200)
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addBlockProperty(db, 'bp-b', 'holder-b', 'prop-employer')
    addPropertyValue(db, 'v-a', 'bp-a', 'calvino')
    addPropertyValue(db, 'v-b', 'bp-b', 'acme')

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', null)
    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe('calvino')
  })

  it('leaves out a value only a holder in the Trash holds', () => {
    db = seedDb()
    // An older page in the Trash and a live one, each holding the address
    // in a value of its own, and a third value only the trashed page holds.
    addBlock(db, 'old-page', 'Morphine Band', 0)
    addBlock(db, 'live-page', 'Album', 0)
    addBlock(db, 'old-address', 'https://morphineband.com', 100)
    addBlock(db, 'old-archive', 'https://arquivo.pt/morphineband', 200)
    addBlock(db, 'shared', 'Boston', 300)
    addBlockProperty(db, 'bp-old', 'old-page', 'prop-author')
    addBlockProperty(db, 'bp-live', 'live-page', 'prop-author')
    addPropertyValue(db, 'v-old-1', 'bp-old', 'old-address')
    addPropertyValue(db, 'v-old-2', 'bp-old', 'old-archive')
    addPropertyValue(db, 'v-old-3', 'bp-old', 'shared')
    addPropertyValue(db, 'v-live', 'bp-live', 'shared')
    db.exec("INSERT INTO trash (block_id, trashed_at) VALUES ('old-page', 0)")

    // A value the live page holds too stays offered.
    expect(propertyValueSuggestions(ctxFor(db), 'prop-author', '', null).map((b) => b.id)).toEqual(['shared'])
  })

  it('leaves out a value reading what the cell reads', () => {
    db = seedDb()
    addBlock(db, 'page-a', 'Page A', 0)
    addBlock(db, 'page-b', 'Page B', 0)
    addBlock(db, 'a-address', 'https://morphineband.com', 100)
    addBlock(db, 'b-address', 'https://morphineband.com', 200)
    addBlock(db, 'b-shop', 'https://morphineband.com/shop', 300)
    addBlockProperty(db, 'bp-a', 'page-a', 'prop-author')
    addBlockProperty(db, 'bp-b', 'page-b', 'prop-author')
    addPropertyValue(db, 'v-a', 'bp-a', 'a-address')
    addPropertyValue(db, 'v-b', 'bp-b', 'b-address')
    addPropertyValue(db, 'v-b2', 'bp-b', 'b-shop')

    // Page A's cell, reading its address: B's same address is no suggestion.
    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', 'https://morphineband.com', 'a-address')
    expect(results.map((b) => b.id)).toEqual(['b-shop'])
  })

  it('lists values reading alike once, a node with a place first', () => {
    db = seedDb()
    addBlock(db, 'page-a', 'Page A', 0)
    addBlock(db, 'page-b', 'Page B', 0)
    addBlock(db, 'page-c', 'Page C', 0)
    addBlock(db, 'four-a', '4', 100)
    addBlock(db, 'four-b', '4', 300)
    addBlock(db, 'five', '5', 200)
    addBlock(db, 'lisbon-own', 'Lisbon', 500)
    addBlock(db, 'lisbon-node', 'Lisbon', 400)
    db.exec("INSERT INTO placements (id, block_id, parent_id) VALUES ('p-lisbon', 'lisbon-node', 'lib')")
    addBlockProperty(db, 'bp-a', 'page-a', 'prop-author')
    addBlockProperty(db, 'bp-b', 'page-b', 'prop-author')
    addBlockProperty(db, 'bp-c', 'page-c', 'prop-author')
    addPropertyValue(db, 'v-a', 'bp-a', 'four-a')
    addPropertyValue(db, 'v-b', 'bp-b', 'four-b')
    addPropertyValue(db, 'v-c', 'bp-c', 'five')
    addPropertyValue(db, 'v-a2', 'bp-a', 'lisbon-own')
    addPropertyValue(db, 'v-b2', 'bp-b', 'lisbon-node')

    // Newest first by the newest of each text; the node stands for Lisbon.
    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', null)
    expect(results.map((b) => b.id)).toEqual(['lisbon-node', 'four-b', 'five'])
  })

  it("leaves out another cell's own text beside a pill", () => {
    db = seedDb()
    addBlock(db, 'holder-a', 'Book A', 0)
    addBlock(db, 'mixed', 'Directed by [[id:wkw][Chen Ka-wing]]', 100)
    addBlock(db, 'placed', 'After [[id:wkw][Chen Ka-wing]]', 200)
    db.exec("INSERT INTO placements (id, block_id, parent_id) VALUES ('p1', 'placed', 'lib')")
    addBlockProperty(db, 'bp-a', 'holder-a', 'prop-author')
    addPropertyValue(db, 'v-mixed', 'bp-a', 'mixed')
    addPropertyValue(db, 'v-placed', 'bp-a', 'placed')

    const results = propertyValueSuggestions(ctxFor(db), 'prop-author', '', null)
    expect(results.map(r => r.id)).toEqual(['placed'])
  })
})

describe('reorderPropertyValues', () => {
  let db: Db | null = null

  afterEach(() => {
    db?.close()
    db = null
  })

  // Just the table and the index that made a swap fail: the real schema's
  // UNIQUE (property_id, position).
  function seedValues(ids: string[]): Db {
    const conn = new Database(':memory:')
    conn.exec(
      `CREATE TABLE block_property_values (
                id TEXT PRIMARY KEY,
                property_id TEXT NOT NULL,
                value TEXT NOT NULL DEFAULT '',
                ref_block_id TEXT,
                position INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE UNIQUE INDEX uq_block_property_values_property_position
                ON block_property_values(property_id, position);`,
    )
    const insert = conn.prepare(
      `INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at)
           VALUES (?, 'bp', '', NULL, ?, 0, 0)`,
    )
    ids.forEach((id, i) => insert.run(id, i))
    return conn
  }

  function order(conn: Db): string[] {
    return (conn
      .prepare("SELECT id FROM block_property_values WHERE property_id = 'bp' ORDER BY position")
      .all() as Array<{ id: string }>).map(r => r.id)
  }

  it('swaps two neighbours without tripping the position index', () => {
    db = seedValues(['a', 'b', 'c'])
    reorderPropertyValues({ db, requestOrgSync: () => {} }, 'bp', ['a', 'c', 'b'])
    expect(order(db)).toEqual(['a', 'c', 'b'])
  })

  it('inserts a value in the middle of the field', () => {
    // Enter beside the first of two values appends a new one, then asks for
    // it to sit second.
    db = seedValues(['a', 'b', 'new'])
    reorderPropertyValues({ db, requestOrgSync: () => {} }, 'bp', ['a', 'new', 'b'])
    expect(order(db)).toEqual(['a', 'new', 'b'])
  })
})
