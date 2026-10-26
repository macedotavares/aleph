// One pass of the semantic index (docs/plans/s2-semantic-index.md), with a
// fake embedder: it embeds what changed since the last pass, and only that,
// and drops what is gone.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { trashBlock } from '../services/trash.js'
import { runPass } from './indexer.js'
import { VectorIndex, nearest, openVectorStore, type VectorStore } from './vector-store.js'

const STAMP = '[2026-09-30 Wed 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const PROJECT = id(1)
const CHILD = id(2)
const OTHER = id(3)

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Loja online Lusomar\n${drawer(PROJECT)}` +
  `**** Portes grátis a partir de 35 €\n${drawer(CHILD)}` +
  `*** Receita de bacalhau com natas\n${drawer(OTHER)}`

/** A vector from a text's hash; it counts every text it embeds. */
function fakeEmbedder() {
  const embedded: string[] = []
  const embed = async (texts: string[]) => {
    embedded.push(...texts)
    return texts.map((t) => {
      const h = createHash('sha256').update(t).digest()
      const v = Float32Array.from({ length: 8 }, (_, k) => h[k]! - 128)
      const n = Math.hypot(...v)
      return v.map((x) => x / n)
    })
  }
  return { embed, embedded }
}

let dir: string
let db: Database
let ctx: Ctx
let store: VectorStore
let index: VectorIndex

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-indexer-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
  store = openVectorStore(join(dir, 'vectors.db'), { id: 'fake', dimensions: 8 })
  index = new VectorIndex(8)
})
afterEach(() => {
  store.close()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a pass of the semantic index', () => {
  it('embeds every block first, and nothing the second time', async () => {
    const first = fakeEmbedder()
    const r1 = await runPass(ctx, store, index, first.embed)
    expect(r1).toEqual({ total: 3, embedded: 3, removed: 0 })
    expect(index.size).toBe(3)

    const second = fakeEmbedder()
    const r2 = await runPass(ctx, store, index, second.embed)
    expect(r2.embedded).toBe(0)
    expect(second.embedded).toEqual([])
  })

  it('embeds an edited block again, and its children when a parent is renamed', async () => {
    await runPass(ctx, store, index, fakeEmbedder().embed)
    updateBlock(ctx, OTHER, 'Receita de bacalhau à Brás', null)
    const edit = fakeEmbedder()
    expect((await runPass(ctx, store, index, edit.embed)).embedded).toBe(1)
    expect(edit.embedded[0]).toContain('bacalhau à Brás')

    // The child's document carries its parent's heading.
    updateBlock(ctx, PROJECT, 'Loja online da Lusomar', null)
    const rename = fakeEmbedder()
    expect((await runPass(ctx, store, index, rename.embed)).embedded).toBe(2)
    expect(rename.embedded.some((t) => t.startsWith('Loja online da Lusomar\nPortes'))).toBe(true)
  })

  it('drops a trashed block, and one a rule now leaves out', async () => {
    await runPass(ctx, store, index, fakeEmbedder().embed)
    trashBlock(ctx, OTHER)
    updateBlock(ctx, CHILD, '...', null)
    const r = await runPass(ctx, store, index, fakeEmbedder().embed)
    expect(r.removed).toBe(2)
    expect(index.size).toBe(1)
    expect(store.hashes().has(OTHER)).toBe(false)
  })

  it('finds a block by its vector, as a search would', async () => {
    const { embed } = fakeEmbedder()
    await runPass(ctx, store, index, embed)
    const [target] = await embed(['Receita de bacalhau com natas'])
    expect(nearest(index, store, target!, 1)[0]!.blockId).toBe(OTHER)
  })
})
