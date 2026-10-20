// What the graph draws, from a loaded workspace.
//
// A tag's Fields container is configuration, and its bindings are reference
// placements of the property definitions: until 2026-09-28 the graph drew
// the container and every bound property as nodes. And a day node was
// labelled with its number alone.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { WorkspaceCopies } from '../workspace-files.js'
import type { Ctx } from './context.js'
import { getGraphData, getGraphMembership, saveGraphPositions } from './graph.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const FIELDS = 'fa000000-0000-4000-a000-000000000001'
const ROLE = 'fa000000-0000-4000-a000-000000000002'
const ANA = 'fa000000-0000-4000-a000-000000000003'
const RUI = 'fa000000-0000-4000-a000-000000000004'
const DAY = 'fa000000-0000-4000-a000-000000000005'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** Rui knows [[id:${ANA}][Ana]]
${drawer(RUI)}*** Met on [[id:${DAY}][Friday, 25 September]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-25 Friday
${drawer(DAY)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
**** Fields
${drawer(FIELDS, ':KIND: fields\n')}***** [[ref:${ROLE}][role]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** role
${drawer(ROLE, ':TYPE: text\n:MULTI: false\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

/** `fn` on a loaded index, its folder standing in for the workspace's. */
function withCtx<T>(source: string, fn: (ctx: Ctx, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-graph-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} }, dir)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the graph', () => {
  it("leaves a tag's Fields container, and the properties it binds, out", () => {
    withCtx(SOURCE, ctx => {
      const { nodes, edges } = getGraphData(ctx)
      const ids = nodes.map(n => n.id)
      expect(ids).not.toContain(FIELDS)
      expect(ids).not.toContain(ROLE)
      expect(edges.some(e => e.source === FIELDS || e.target === FIELDS)).toBe(false)
      // What content links still draws.
      expect(ids).toEqual(expect.arrayContaining([ANA, RUI, 'tag:person']))
    })
  })

  it('names a day node the way every other surface does', () => {
    withCtx(SOURCE, ctx => {
      const day = getGraphData(ctx).nodes.find(n => n.id === DAY)
      expect(day?.label).toBe('Friday, 25 September')
    })
  })

  // TASKS.md, filed 2026-09-29: saved positions of deleted blocks were never
  // trimmed, though V12's comment says the graph's load trims them.
  it('trims the saved positions of nodes that are gone, and keeps the rest', () => {
    withCtx(SOURCE, ctx => {
      const GONE = 'fa000000-0000-4000-a000-0000000000ff'
      const save = ctx.db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 1, 2, 0)')
      // Gone: a block no longer in the index, a tag nobody carries or names.
      save.run(GONE)
      save.run('tag:vanished')
      // Kept: a node in the graph, a live tag, and a live block that is
      // simply off the graph now (no edge, no tag).
      save.run(ANA)
      save.run('tag:person')
      save.run(ROLE)
      getGraphData(ctx)
      const kept = ctx.db.prepare('SELECT node_id FROM graph_node_positions ORDER BY node_id').pluck().all()
      expect(kept).toEqual([ANA, ROLE, 'tag:person'].sort())
    })
  })

  // V2: the folder keeps a copy of the layout, in whole pixels; the prune's
  // trim reaches it with the next write.
  it('trims the folder’s copy of the layout too', () => {
    withCtx(SOURCE, (ctx, dir) => {
      const copies = new WorkspaceCopies(ctx.db, dir)
      copies.install()
      const GONE = 'fa000000-0000-4000-a000-0000000000ff'
      saveGraphPositions(ctx, [
        { nodeId: GONE, x: 1.2, y: 2 },
        { nodeId: ANA, x: 3, y: 4.6 },
      ])
      copies.flushLayout()
      const copy = () => JSON.parse(readFileSync(join(dir, '.aleph', 'graph-positions.json'), 'utf8')) as unknown
      expect(copy()).toEqual({ [ANA]: [3, 5], [GONE]: [1, 2] })
      getGraphData(ctx)
      copies.flushLayout()
      expect(copy()).toEqual({ [ANA]: [3, 5] })
      copies.close()
    })
  })

  // Your word, 2026-10-16: "Show in Graph" on a plain row opened a graph
  // that has no node for it. The menu offers it only for a block the graph
  // draws, and a tag's own block focuses its tag's node.
  it('lists the blocks the graph draws, a carried tag by its node, and no other', () => {
    const PLAIN = 'fa000000-0000-4000-a000-000000000010'
    const source = SOURCE.replace(
      `*** Met on`,
      `*** a plain row\n${drawer(PLAIN)}*** Met on`,
    ).replace(`** Properties`, `*** unused\n** Properties`)
    withCtx(source, ctx => {
      const { nodeOf } = getGraphMembership(ctx)
      const tagBlock = (name: string) =>
        ctx.db.prepare("SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = '00000000-0000-0000-0000-000000000004' AND b.content = ?").pluck().get(name) as string
      // Every block node of the graph, by its own id, and nothing more.
      const blockNodes = getGraphData(ctx).nodes.filter(n => n.kind === 'block').map(n => n.id).sort()
      expect(Object.entries(nodeOf).filter(([id, node]) => id === node).map(([id]) => id).sort()).toEqual(blockNodes)
      expect(nodeOf[ANA]).toBe(ANA)
      expect(nodeOf[DAY]).toBe(DAY)
      // A tag's block, while some block carries it.
      expect(nodeOf[tagBlock('person')]).toBe('tag:person')
      expect(nodeOf[tagBlock('unused')]).toBeUndefined()
      // In no graph: a plain row, the configuration, the anchors.
      for (const id of [PLAIN, FIELDS, ROLE, '00000000-0000-0000-0000-000000000008']) expect(nodeOf[id]).toBeUndefined()
    })
  })
})
