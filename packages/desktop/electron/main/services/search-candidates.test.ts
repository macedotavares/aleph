// A search node read from its candidates gives what the walk gives (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): every kind of
// clause, alone and under All, Any and Not, on a workspace with tags, fields,
// links, tasks, kinds and times, through both reads, the same rows in the
// same order.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type FilterNode } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { planning } from './candidates.js'
import type { Ctx } from './context.js'
import { executeSearchQuery } from './search.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `ec000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const HOME = '00000000-0000-0000-0000-000000000008'
const STATUS = id(900001)
const PARTNER = id(900002)
const SEARCH = id(900021)
const ROWS = 300

function source(): string {
  let rows = ''
  for (let n = 1; n <= ROWS; n++) {
    const keyword = n % 6 === 0 ? 'TODO ' : n % 6 === 1 ? 'DONE ' : ''
    const tags = n % 3 === 0 ? '  :task:' : n % 5 === 0 ? '  :note:' : ''
    // A node held as a value, and one mentioned beside text in a value block.
    const values =
      n % 4 === 0
        ? `:status: ${n % 8 === 0 ? 'open' : 'done'}\n`
        : n % 10 === 3
          ? `:partner: [[id:${id(1)}][Row 1]]\n`
          : n % 10 === 7
            ? `:partner: Met with [[id:${id(2)}][Row 2]]\n`
            : ''
    const closed = keyword === 'DONE ' ? 'CLOSED: [2026-10-21 Wed 10:00]\n' : ''
    const text = n % 7 === 0 ? `[[id:${id(n - 1)}][Row ${n - 1}]]` : n % 5 === 0 ? `Row ${n} links [[id:${id(1)}][Row 1]] apple` : `Row ${n} pear`
    rows += `*** ${keyword}${text}${tags}\n${closed}${drawer(id(n), values)}`
    if (n % 9 === 0) rows += `**** Under ${n} apple\n${drawer(id(10_000 + n))}`
  }
  return (
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME)}${rows}` +
    `*** Search\n${drawer(SEARCH, ':KIND: search\n')}` +
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
    `*** task\n${drawer(id(900011))}` +
    `**** Fields\n${drawer(id(900012), ':KIND: fields\n')}***** [[ref:${STATUS}][status]]\n` +
    `*** note\n${drawer(id(900013))}` +
    `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
    `*** status\n${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}` +
    `*** partner\n${drawer(PARTNER, ':TYPE: node\n:MULTI: false\n')}`
  )
}

const node = (n: number) => ({ type: 'free' as const, raw: `Row ${n}`, refBlockId: id(n) })

const clauses: Array<[string, FilterNode]> = [
  ['a tag', { kind: 'tag', op: 'has-any', tags: ['task'] }],
  ['two tags, all', { kind: 'tag', op: 'has-all', tags: ['task', 'note'] }],
  ['a field', { kind: 'property', key: 'status', op: 'eq', values: [{ type: 'free', raw: 'open' }] }],
  ['a field set', { kind: 'property', key: 'status', op: 'exists', values: [] }],
  ['a field not set', { kind: 'property', key: 'status', op: 'not-exists', values: [] }],
  ['child of', { kind: 'relation', relation: 'child-of', target: id(9) }],
  ['parent of', { kind: 'relation', relation: 'parent-of', target: id(10_009) }],
  ['descendant of', { kind: 'relation', relation: 'descendant-of', target: HOME }],
  ['ancestor of', { kind: 'relation', relation: 'ancestor-of', target: id(10_018) }],
  ['links to', { kind: 'relation', relation: 'links-to', target: id(1) }],
  ['linked from', { kind: 'relation', relation: 'linked-from', target: id(14) }],
  ['references', { kind: 'relation', relation: 'references', target: id(13) }],
  ['words', { kind: 'text', text: 'apple' }],
  ['a phrase', { kind: 'text', text: 'Row 1', exact: true }],
  ['open tasks', { kind: 'task', state: 'todo' }],
  ['any task', { kind: 'task', state: 'any' }],
  ['a kind', { kind: 'block-kind', is: 'link' }],
  ['made on a day', { kind: 'time', field: 'created', op: 'on', date: '2026-10-20' }],
  ['done after a day', { kind: 'time', field: 'done', op: 'after', date: '2026-10-20' }],
  ['a field is a node', { kind: 'property', key: 'partner', op: 'eq', values: [node(1)] }],
  ['a field holds a node beside text', { kind: 'property', key: 'partner', op: 'has-any', values: [node(2)] }],
  ['a field holds a node and its text', { kind: 'property', key: 'partner', op: 'has-all', values: [{ type: 'free', raw: 'Row 1 pear' }, node(1)] }],
  ['in more than one place', { kind: 'shape', shape: 'multi-placed' }],
]

const queries: Array<[string, FilterNode]> = [
  ...clauses,
  ...clauses.slice(0, 12).map(([name, c], i): [string, FilterNode] => {
    const [other, d] = present(clauses[(i * 5 + 3) % clauses.length])
    return [`${name}, and ${other}`, { kind: 'all', children: [c, d] }]
  }),
  ...clauses.slice(0, 6).map(([name, c], i): [string, FilterNode] => {
    const [other, d] = present(clauses[(i * 7 + 2) % clauses.length])
    return [`${name}, or ${other}`, { kind: 'any', children: [c, d] }]
  }),
  ...clauses.slice(0, 6).map(([name, c]): [string, FilterNode] => [`not ${name}, and words`, { kind: 'all', children: [{ kind: 'not', child: c }, present(clauses[12])[1]] }]),
]

describe('a search node read from its candidates', () => {
  let dir: string
  let ctx: Ctx
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-search-candidates-'))
    const db = openDatabase(dir)
    loadWorkspace(db, source())
    ctx = { db, requestOrgSync: () => {} }
  })
  afterAll(() => {
    vi.restoreAllMocks()
    ctx.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const run = async (filter: FilterNode, cap: number) => {
    const spy = vi.spyOn(planning, 'lookupCap').mockReturnValue(cap)
    try {
      return (await executeSearchQuery(ctx, SEARCH, { filter: structuredClone(filter) })).map((r) => r.block.id)
    } finally {
      spy.mockRestore()
    }
  }

  for (const [name, filter] of queries) {
    it(`gives what the walk gives: ${name}`, async () => {
      const walked = await run(filter, 0)
      const looked = await run(filter, Number.MAX_SAFE_INTEGER)
      expect(looked).toEqual(walked)
    })
  }

  it('finds rows for most clauses, so the comparisons compare something', async () => {
    let found = 0
    for (const [, filter] of clauses) if ((await run(filter, 0)).length > 0) found += 1
    expect(found).toBeGreaterThanOrEqual(clauses.length - 2)
  })
})
