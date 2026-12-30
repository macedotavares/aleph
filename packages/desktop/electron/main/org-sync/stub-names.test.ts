// The node a load makes for an id something names with no heading (its pass 5) reads as the label that named it, a
// label's own way of writing its characters kept: `a *starred* word` shown in a link is not bold in the node (backlog
// #1860). A link's label typed with markup in Emacs gives its words, as the link shows them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { escapeOrgLabel, hostTimeZone, wordsAsText } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from './load-files.js'
import { serializeWorkspace } from './sync.js'
import { reloadByHeading } from './reload-plan.js'

const HOLDER = 'aa000000-0000-4000-a000-000000000001'
const GONE = 'aa000000-0000-4000-a000-000000000002'
const FIELD = 'aa000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n${extra}:END:\n`
const file = (row: string, extra = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${row}
${drawer(HOLDER, extra)}** Library
${drawer('00000000-0000-0000-0000-000000000006')}** Properties
${drawer('00000000-0000-0000-0000-000000000003')}*** seen
${drawer(FIELD, ':TYPE: free\n')}`

/** Labels as a person reads them. */
const LABELS = ['Plain words', 'a *starred* word', '=IF(x="203";1;0)', 'snake_case and _this_', 'a [[bracketed]] pair]', 'Q1 [draft]']

let root: string
let dbs: Database[]

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-stub-names-'))
  dbs = []
})

afterEach(() => {
  for (const db of dbs) db.close()
  rmSync(root, { recursive: true, force: true })
})

const load = (text: string): Database => {
  const db = openDatabase(join(root, String(dbs.length)))
  dbs.push(db)
  loadFiles(db, text, { zone: hostTimeZone() })
  return db
}
const nameOf = (db: Database) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(GONE) as string

/** The stub's text after a load of `text`, held to be what a reload that finds the same names it. */
function named(text: string): string {
  const name = nameOf(load(text))
  const kept = load(file('Nothing yet'))
  expect(reloadByHeading(kept, { text: file('Nothing yet'), trash: '' }, { text, trash: '' }).ok).toBe(true)
  expect(nameOf(kept)).toBe(name)
  return name
}

describe('the node made for an id with no heading', () => {
  it.each(LABELS)('named by a link, reads as its label: %s', (label) => {
    const name = named(file(`See [[id:${GONE}][${escapeOrgLabel(label)}]] today`))
    expect(name).toBe(wordsAsText(label))
  })

  it.each(LABELS)('named by a value, reads as its label: %s', (label) => {
    const name = named(file('A row', `:seen: [[id:${GONE}][${escapeOrgLabel(label)}]]\n`))
    expect(name).toBe(wordsAsText(label))
  })

  // A label's last `]` is kept from the link's `]]` by a space nobody sees, which is the label's alone (backlog #2253).
  it.each([
    ['a link', file(`See [[id:${GONE}][${escapeOrgLabel('Q1 [draft]')}]] today`)],
    ['a value', file('A row', `:seen: [[id:${GONE}][${escapeOrgLabel('Q1 [draft]')}]]\n`)],
  ])('named by %s ending in ], keeps no invisible character in the index or the file, over three rebuilds', (_by, text) => {
    let files = text
    for (let rebuild = 0; rebuild < 3; rebuild += 1) {
      const db = load(files)
      expect(nameOf(db)).toBe('Q1 [draft]')
      files = serializeWorkspace(db)
      expect(files.split('\n').filter((line) => /^\*+ Q1 /u.test(line) && line.includes('\u200b'))).toEqual([])
    }
  })

  it('named by a label typed with markup, takes its words', () => {
    expect(named(file(`See [[id:${GONE}][a *bold* word]] today`))).toBe('a bold word')
  })
})
