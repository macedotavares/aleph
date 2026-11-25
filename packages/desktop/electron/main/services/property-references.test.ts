// A field's page and a tag's page list what points at them once each: a
// field's places in tags' Fields are "Used by tags", and stay out of "Cloned
// in"; a tag that extends another is "Extended by", and nothing else. Any
// other place of the field still shows in "Cloned in".

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getBlockReferences } from './placements.js'

const STAMP = '[2026-11-24 Tue 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `pr000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const NOTES = id(1)
const BOOK = id(10)
const NOVEL = id(12)
const AUTHOR = id(20)

// `author` bound in #book's and #novel's Fields, and placed once more on a
// page of notes; #novel extends #book.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Reading notes', NOTES) +
  `**** [[id:${AUTHOR}][author]]\n` +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'book', BOOK) +
  h(4, 'Fields', id(11), ':KIND: fields\n') +
  `***** [[ref:${AUTHOR}][author]]\n` +
  h(3, 'novel', NOVEL, ':EXTENDS: book\n') +
  h(4, 'Fields', id(13), ':KIND: fields\n') +
  `***** [[ref:${AUTHOR}][author]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'author', AUTHOR, ':TYPE: free\n')

let dir: string
let db: Database
const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
// Read as the node's own page shows it: through its home, under its anchor.
const refs = (blockId: string, home: string) => getBlockReferences(ctx(), blockId, 50, 0, 50, 0, 50, 0, home)
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const TAGS = '00000000-0000-0000-0000-000000000004'

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-property-references-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe("a field's page", () => {
  it('lists the tags whose Fields hold it under Used by tags alone, and its other places under Cloned in', () => {
    const r = refs(AUTHOR, PROPERTIES)
    expect(r.usedByTags.map((e) => e.block.content).sort()).toEqual(['book', 'novel'])
    expect(r.clonedIn.map((c) => c.parent.block.content)).toEqual(['Reading notes'])
    expect(r.clonedInTotal).toBe(1)
  })
})

describe("a tag's page", () => {
  it('lists a tag that extends it under Extended by alone', () => {
    const r = refs(BOOK, TAGS)
    expect(r.extendedBy.map((e) => e.block.content)).toEqual(['novel'])
    expect(r.clonedIn).toEqual([])
    expect(r.mentionedIn).toEqual([])
  })
})
