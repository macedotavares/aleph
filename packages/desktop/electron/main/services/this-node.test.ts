// "This node" in clauses (FD2, docs/plans/fields.md): a clause's node named
// by where the search node sits; a tag's template copies a search node with
// its query, and each copy finds its own results.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, THIS_NODE, THIS_PARENT } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag } from './tag-edits.js'
import { executeSearchQuery } from './search.js'
import { getSearchQuery, setSearchQuery } from './search-queries.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PROJECT = 'tn000000-0000-4000-a000-000000000001'
const SEARCH = 'tn000000-0000-4000-a000-000000000002'
const STEP_A = 'tn000000-0000-4000-a000-000000000003'
const OTHER = 'tn000000-0000-4000-a000-000000000004'
const STEP_B = 'tn000000-0000-4000-a000-000000000005'
const TEMPLATE_SEARCH = 'tn000000-0000-4000-a000-000000000006'
const LARDO = 'tn000000-0000-4000-a000-000000000007'
const ANA = 'tn000000-0000-4000-a000-000000000008'
const COMPANY = 'tn000000-0000-4000-a000-000000000009'
const HOME = '00000000-0000-0000-0000-000000000008'

const query = (filter: object) => `:KIND: search\n:QUERY: ${JSON.stringify({ filter })}\n`

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'Project', PROJECT) +
  h(4, 'Its steps', SEARCH, query({ kind: 'relation', relation: 'child-of', target: THIS_NODE })) +
  h(4, 'Step A', STEP_A) +
  h(3, 'Other', OTHER) +
  h(4, 'Step B', STEP_B) +
  h(3, 'Lardo', LARDO) +
  h(3, 'Ana', ANA, `:company: [[id:${LARDO}][Lardo]]\n`) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'empresa', 'tn000000-0000-4000-a000-000000000020') +
  h(4, 'Template', 'tn000000-0000-4000-a000-000000000021', ':KIND: template\n') +
  h(5, '', TEMPLATE_SEARCH, query({ kind: 'property', key: 'company', op: 'eq', values: [{ type: 'free', raw: 'This node', refBlockId: THIS_NODE }] })) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'company', COMPANY, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')

async function withWorkspace(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-this-node-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    await fn({ db, requestOrgSync: () => {} } as Ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const ids = async (ctx: Ctx, searchId: string) =>
  (await executeSearchQuery(ctx, searchId, present(getSearchQuery(ctx, searchId)))).map((r) => r.block.id)

describe('"this node" in a clause', () => {
  it('names the block the search node sits under', () =>
    withWorkspace(async (ctx) => {
      expect(await ids(ctx, SEARCH)).toEqual([STEP_A])
    }))

  it("names that block's parent", () =>
    withWorkspace(async (ctx) => {
      setSearchQuery(ctx, SEARCH, { filter: { kind: 'relation', relation: 'child-of', target: THIS_PARENT } })
      // Project holds the search node, and a search never lists its own
      // ancestors.
      expect((await ids(ctx, SEARCH)).sort()).toEqual([OTHER, LARDO, ANA].sort())
    }))

  it("is kept as words in the file", () =>
    withWorkspace(async (ctx) => {
      expect(serializeWorkspace(ctx.db)).toContain('"target":"this"')
    }))

  it("in a tag's template, each tagged block's copy finds its own results", () =>
    withWorkspace(async (ctx) => {
      addTag(ctx, LARDO, 'empresa')
      const copy = ctx.db
        .prepare("SELECT id FROM blocks WHERE template_source_id = ? AND kind = 'search'")
        .pluck()
        .get(TEMPLATE_SEARCH) as string
      expect(copy).toBeDefined()
      expect(await ids(ctx, copy)).toEqual([ANA])
      // The template's query changed: the unedited copy follows.
      setSearchQuery(ctx, TEMPLATE_SEARCH, { filter: { kind: 'relation', relation: 'links-to', target: THIS_NODE } })
      expect(getSearchQuery(ctx, copy)?.filter).toEqual({ kind: 'relation', relation: 'links-to', target: THIS_NODE })
    }))
})
