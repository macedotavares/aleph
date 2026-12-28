// The node a load makes for an id something names with no heading (its pass 5) reads as the label that named it, a
// label's own way of writing its characters kept: `a *starred* word` shown in a link is not bold in the node (backlog
// #1860). A link's label typed with markup in Emacs gives its words, as the link shows them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { escapeOrgLabel, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from './load-files.js'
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
const LABELS = ['Plain words', 'a *starred* word', '=IF(x="203";1;0)', 'snake_case and _this_', 'a [[bracketed]] pair]']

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
    expect(name).toBe(escapeOrgLabel(label))
  })

  it.each(LABELS)('named by a value, reads as its label: %s', (label) => {
    const name = named(file('A row', `:seen: [[id:${GONE}][${escapeOrgLabel(label)}]]\n`))
    expect(name).toBe(escapeOrgLabel(label))
  })

  it('named by a label typed with markup, takes its words', () => {
    expect(named(file(`See [[id:${GONE}][a *bold* word]] today`))).toBe('a bold word')
  })
})
