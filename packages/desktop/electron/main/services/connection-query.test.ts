// A search as a connection writes it (docs/plans/mcp-guide.md, step 3): each
// kind of condition is read into the filter a search node keeps and back into
// the same shape; names are made the workspace's; and a search naming what
// the workspace lacks is refused whole, every problem by its path, with
// nothing written.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAY_ROW, PROJECT, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { queryForApp, queryFromApp } from './connection-query.js'
import { createPropertyDefinition } from './property-definitions.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-query-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const blocks = () => db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
const roundTrip = (given: unknown) => queryForApp(queryFromApp(ctx(), given))

describe('a search an app writes', () => {
  it('reads each kind of condition back as it was given', () => {
    const conditions: unknown[] = [
      { kind: 'tag', op: 'has-all', tags: ['task', 'note'] },
      { kind: 'tag', op: 'exists' },
      { kind: 'property', key: 'status', op: 'eq', values: ['Todo'] },
      { kind: 'property', key: 'director', op: 'eq', values: [{ node: PROJECT }] },
      { kind: 'property', key: 'director', op: 'exists', values: [] },
      { kind: 'relation', relation: 'child-of', target: PROJECT },
      { kind: 'relation', relation: 'part-of', target: 'this', depth: 2 },
      { kind: 'text', text: 'seed trays', exact: true },
      { kind: 'meaning', text: 'winter planting', count: 25 },
      { kind: 'task', state: 'open' },
      { kind: 'task', state: 'done' },
      { kind: 'time', field: 'created', op: 'within', days: 7 },
      { kind: 'time', field: 'done', op: 'on', date: 'today' },
      { kind: 'time', field: 'edited', op: 'before', date: '2026-09-30T12:00' },
      { kind: 'shape', shape: 'multi-placed' },
      { kind: 'block-kind', is: 'search' },
      { kind: 'block-kind', is: 'formula' },
      { kind: 'origin', from: 'app', edited: 'no' },
      { kind: 'not', child: { kind: 'task', state: 'any' } },
    ]
    for (const c of conditions) expect(roundTrip(c)).toEqual(c)
    const all = { kind: 'any', children: conditions }
    expect(roundTrip(all)).toEqual(all)
  })

  it('keeps an open task as todo, a value typed by its definition, and a tag by its own name', () => {
    const filter = queryFromApp(ctx(), {
      kind: 'all',
      children: [
        { kind: 'tag', tags: ['#Task'] },
        { kind: 'task', state: 'open' },
        { kind: 'property', key: 'STATUS', op: 'eq', values: ['todo'] },
        { kind: 'property', key: 'director', op: 'eq', values: [{ node: 'fe100000' }] },
      ],
    })
    expect(filter).toEqual({
      kind: 'all',
      children: [
        { kind: 'tag', op: 'has-any', tags: ['task'] },
        { kind: 'task', state: 'todo' },
        { kind: 'property', key: 'status', op: 'eq', values: [{ type: 'free', raw: 'Todo' }] },
        { kind: 'property', key: 'director', op: 'eq', values: [{ type: 'free', raw: 'Something happened', refBlockId: DAY_ROW }] },
      ],
    })
  })

  it('refuses an option the property lacks, naming its options', () => {
    expect(() => queryFromApp(ctx(), { kind: 'property', key: 'status', op: 'eq', values: ['Maybe'] })).toThrow(
      'query.values[0]: “Maybe” is none of status’s options: Todo, Done.',
    )
  })

  it('names every problem by its path, and writes nothing', () => {
    const before = blocks()
    let message = ''
    try {
      queryFromApp(ctx(), {
        kind: 'all',
        children: [
          { kind: 'task', state: 'open' },
          { kind: 'property', key: 'Priority', op: 'eq', values: ['high'] },
          { kind: 'tag', tags: ['recipe'] },
          { kind: 'relation', relation: 'child-of', target: 'fd000000' },
          { kind: 'colour', is: 'red' },
        ],
      })
    } catch (err) {
      message = (err as Error).message
    }
    expect(message).toContain('The search has 4 problems:\n')
    expect(message).toContain('- query.children[1]: no property named “Priority”. tags_and_properties lists the workspace’s properties.')
    expect(message).toContain('- query.children[2].tags[0]: no tag named “recipe”. tags_and_properties lists the workspace’s tags.')
    expect(message).toContain('- query.children[3]: more than one node has an id starting “fd000000”: give more of it.')
    expect(message).toContain('- query.children[4]: “colour” is no kind of condition: all, any, not, tag, property, relation, text, meaning, task, time, shape, block-kind, origin.')
    expect(message).toMatch(/\nNothing was written\.$/)
    expect(blocks()).toBe(before)
  })

  it('refuses a meaning condition inside not, and a date that is none', () => {
    expect(() => queryFromApp(ctx(), { kind: 'not', child: { kind: 'all', children: [{ kind: 'meaning', text: 'seeds' }] } })).toThrow(
      'query: a meaning condition can’t sit inside not.',
    )
    expect(() => queryFromApp(ctx(), { kind: 'time', field: 'created', op: 'on', date: 'yesterday' })).toThrow('“yesterday” is no date')
    expect(() => queryFromApp(ctx(), { kind: 'task' })).toThrow('query: state is needed.')
    expect(() => queryFromApp(ctx(), { kind: 'shape', shape: 'round' })).toThrow('query: shape takes one of: children, multi-placed.')
  })
})

describe('"this-day" in a search an app writes (#1587)', () => {
  it('takes this-day as a Date property’s value and as a Date condition’s date, and gives it back as it was', () => {
    createPropertyDefinition(ctx(), 'due', 'date', false)
    const property = { kind: 'property', key: 'due', op: 'eq', values: ['this-day'] }
    expect(queryFromApp(ctx(), property)).toEqual({ kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: '', dateConstant: 'this-day' }] })
    expect(roundTrip(property)).toEqual(property)
    for (const op of ['on', 'before', 'after']) {
      const time = { kind: 'time', field: 'created', op, date: 'this-day' }
      expect(roundTrip(time)).toEqual(time)
    }
  })

  it('refuses within the last days with a date, and names this-day among the dates it takes', () => {
    expect(() => queryFromApp(ctx(), { kind: 'time', field: 'created', op: 'within', date: 'this-day' })).toThrow('query: days is needed.')
    createPropertyDefinition(ctx(), 'due', 'date', false)
    expect(() => queryFromApp(ctx(), { kind: 'property', key: 'due', op: 'eq', values: ['someday'] })).toThrow(
      '“someday” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM, today, now or this-day.',
    )
    expect(() => queryFromApp(ctx(), { kind: 'time', field: 'created', op: 'on', date: 'yesterday' })).toThrow(
      '“yesterday” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM with before and after, today with on, or this-day.',
    )
  })
})
