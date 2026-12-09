// The semantic index's passes (docs/plans/s2-semantic-index.md; EA9,
// docs/plans/ea9-semantic-index-by-change.md), with a fake embedder: a pass
// embeds what changed since the last, and only that, and drops what is gone.
// A pass by change, taking the change sets of the writer's cases and its
// random walk, leaves the store as a whole pass would.
//
// A pass by change and a whole pass both read their documents through
// semantic-documents.ts (`semanticDocuments` and `listSemanticDocuments`,
// which build each with `documentOf` and hash it through `documentText`), so a
// change to what a document says, made alike on both sides, passes the cases
// and the walk that compare a pass by change with a whole one (test audit
// MD11). semantic-documents.test.ts's fixed cases hold what a document says
// with their answers written out, and its pinned digest holds every document
// the indexer embeds. With `documentText`'s path separator changed (Table
// 2.1, row 26 of docs/test-audit.md), the comparisons with a whole pass and
// the walk passed, and three cases here failed, "reads the row under a typed
// value again" when the holder renamed, when the value renamed and when its
// first holder lets it go, with semantic-documents' path case and its pinned
// digest (ME5).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { DAYS_BLOCK_ID, present } from '@aleph/shared'
import {
  HOME as HOME_W,
  NOTE_TAG,
  SOURCE as WRITER_SOURCE,
  STATUS,
  TAGS as TAGS_W,
  TODO as TODO_W,
  placementOf,
  seeded,
  walkOps,
} from '../../../test-support/writer-workspace.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { exchange, settled, withDevices } from '../../../test-support/devices.js'
import { ChangeSets } from '../change-sets.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renameTag } from '../services/tag-edits.js'
import { createBlock } from '../services/block-edits.js'
import { updatePropertyDefinition } from '../services/property-definitions.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { documentText, listSemanticDocuments } from '../services/semantic-documents.js'
import { setTagExtends } from '../services/tag-extends.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { removeValue } from '../services/value-removal.js'
import { TrashHeldWatch } from '../services/trash-held.js'
import { GatheredChanges } from './changes.js'
import { runChanges, runWhole, wholeOwed } from './indexer.js'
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
      const v = Float32Array.from({ length: 8 }, (_, k) => present(h[k]) - 128)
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
    const r1 = await runWhole(ctx, store, index, first.embed)
    expect(r1).toEqual({ total: 3, read: 3, embedded: 3, removed: 0, changed: new Set([PROJECT, CHILD, OTHER]) })
    expect(index.size).toBe(3)

    const second = fakeEmbedder()
    const r2 = await runWhole(ctx, store, index, second.embed)
    expect(r2.embedded).toBe(0)
    expect(second.embedded).toEqual([])
  })

  it('embeds an edited block again, and its children when a parent is renamed', async () => {
    await runWhole(ctx, store, index, fakeEmbedder().embed)
    updateBlock(ctx, OTHER, 'Receita de bacalhau à Brás', null)
    const edit = fakeEmbedder()
    expect((await runWhole(ctx, store, index, edit.embed)).embedded).toBe(1)
    expect(edit.embedded[0]).toContain('bacalhau à Brás')

    // The child's document carries its parent's heading.
    updateBlock(ctx, PROJECT, 'Loja online da Lusomar', null)
    const rename = fakeEmbedder()
    expect((await runWhole(ctx, store, index, rename.embed)).embedded).toBe(2)
    expect(rename.embedded.some((t) => t.startsWith('Loja online da Lusomar\nPortes'))).toBe(true)
  })

  it('takes a trashed block out of the search, and one a rule now leaves out, keeping their vectors', async () => {
    await runWhole(ctx, store, index, fakeEmbedder().embed)
    trashBlock(ctx, OTHER)
    updateBlock(ctx, CHILD, '...', null)
    const r = await runWhole(ctx, store, index, fakeEmbedder().embed)
    expect(r.removed).toBe(2)
    expect(index.size).toBe(1)
    expect(store.hashesOf([OTHER]).get(OTHER)).toEqual({ hash: expect.any(String), live: false })

    // Restored, it is searched again with no model call.
    restoreBlock(ctx, OTHER)
    const back = fakeEmbedder()
    expect((await runWhole(ctx, store, index, back.embed)).embedded).toBe(0)
    expect(back.embedded).toEqual([])
    expect(index.size).toBe(2)
    expect(present(nearest(index, store, present((await fakeEmbedder().embed(['Receita de bacalhau com natas']))[0]), 1)[0]).blockId).toBe(OTHER)
  })

  it('deletes the vectors of blocks gone from the index', async () => {
    await runWhole(ctx, store, index, fakeEmbedder().embed)
    db.prepare('DELETE FROM blocks WHERE id = ?').run(OTHER)
    const r = await runWhole(ctx, store, index, fakeEmbedder().embed)
    expect(r.removed).toBe(1)
    expect(store.hashes().has(OTHER)).toBe(false)
    expect(index.size).toBe(2)
  })

  it('goes a slice at a time, and a quit resumes where it stopped', async () => {
    const first = fakeEmbedder()
    let reached = 0
    await expect(
      runWhole(ctx, store, index, first.embed, {
        slice: 2,
        onSlice: (to, done) => {
          reached = to
          // A quit after the first slice.
          if (done >= 2) throw new Error('quit')
        },
      }),
    ).rejects.toThrow('quit')
    const rest = fakeEmbedder()
    const seen: Array<[number, number]> = []
    await runWhole(ctx, store, index, rest.embed, { from: reached, slice: 2, onSlice: (_to, done, total) => seen.push([done, total]) })
    // Nothing embedded twice, and every document once.
    expect(first.embedded.length + rest.embedded.length).toBe(3)
    expect(new Set([...first.embedded, ...rest.embedded]).size).toBe(3)
    expect(present(seen.at(-1))[0]).toBe(present(seen.at(-1))[1])
    expect(index.size).toBe(3)
  })

  it('finds a block by its vector, as a search would', async () => {
    const { embed } = fakeEmbedder()
    await runWhole(ctx, store, index, embed)
    const [target] = await embed(['Receita de bacalhau com natas'])
    expect(present(nearest(index, store, present(target), 1)[0]).blockId).toBe(OTHER)
  })
})

/** Thrown by a case's check to end the case after the step it names. */
class StoppedAfterStep extends Error {}

describe('a pass by change', () => {
  /** The writer's workspace as a session holds it, with a store and an index after a whole pass. */
  async function session(source = WRITER_SOURCE) {
    const db = openDatabase(join(dir, `ws-${Math.random().toString(36).slice(2)}`))
    loadWorkspace(db, source)
    return heldOn(db, true)
  }

  /** `db` as a session holds it, with a store and an index after a whole pass; `owned`, closed with them. */
  async function heldOn(db: Database, owned: boolean) {
    const writer = new OrgWriter(db)
    writer.install()
    writer.render()
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    const changes = new ChangeSets(db)
    changes.install()
    const ctx: Ctx = { db, requestOrgSync: () => { trashHeld.settle() } }
    const store = openVectorStore(join(dir, `vectors-${Math.random().toString(36).slice(2)}.db`), { id: 'fake', dimensions: 8 })
    const index = new VectorIndex(8)
    await runWhole(ctx, store, index, fakeEmbedder().embed)
    const gathered = new GatheredChanges()
    /** What the writes since the last drain named, gathered as the session gathers it. */
    const drain = () => {
      const body = changes.drain()
      if (body !== null) gathered.add(body)
    }
    /** The store as a whole pass would leave it, and as it is: a vector searched for each document, and kept for none gone. */
    const differences = (label: string): string => {
      const wanted = new Map(
        listSemanticDocuments(ctx)
          .filter((d) => d.excludedBy.length === 0)
          .map((d) => [d.blockId, createHash('sha1').update(documentText(d, 'full')).digest('hex')]),
      )
      const stored = store.hashesOf([...store.hashes().keys()])
      const existing = new Set(db.prepare('SELECT id FROM blocks').pluck().all() as string[])
      const out: string[] = []
      for (const [id, hash] of wanted) {
        const kept = stored.get(id)
        if (kept === undefined) out.push(`${id}: missing`)
        else if (kept.hash !== hash) out.push(`${id}: stale`)
        else if (!kept.live) out.push(`${id}: out of the search`)
      }
      for (const [id, kept] of stored) {
        if (wanted.has(id)) continue
        if (kept.live) out.push(`${id}: searched, no document`)
        else if (!existing.has(id)) out.push(`${id}: kept, gone from the index`)
      }
      if (index.size !== wanted.size) out.push(`the index holds ${index.size}, the documents are ${wanted.size}`)
      return out.length === 0 ? '' : `${label}:\n  ${out.join('\n  ')}`
    }
    const pass = (embed = fakeEmbedder().embed) => runChanges(ctx, store, index, embed, gathered.take())
    const close = () => {
      store.close()
      if (owned) db.close()
    }
    return { db, ctx, store, index, drain, differences, pass, close }
  }

  for (const [name, run] of SCENARIOS) {
    it(`leaves the store as a whole pass would: ${name}`, async () => {
      const s = await session()
      let steps = 0
      try {
        run(s.ctx, () => {
          steps++
          s.drain()
        })
        s.drain()
        await s.pass()
        expect(s.differences(name)).toBe('')
      } finally {
        s.close()
      }
      // And after every step before the last. A pass waits on promises the case's own steps cannot, so the case
      // runs again for each step, stopped after it, and the pass and the comparison run there: a step that leaves
      // the store wrong fails, though a later step repairs it.
      for (let stopAt = 1; stopAt < steps; stopAt++) {
        const again = await session()
        try {
          let seen = 0
          try {
            run(again.ctx, () => {
              again.drain()
              if (++seen === stopAt) throw new StoppedAfterStep()
            })
          } catch (err) {
            if (!(err instanceof StoppedAfterStep)) throw err
          }
          again.drain()
          await again.pass()
          expect(again.differences(`${name}, after step ${String(stopAt)}`)).toBe('')
        } finally {
          again.close()
        }
      }
    })
  }

  // After another computer's take (test audit W21): the taker gathers what its take and its settle wrote, as the
  // session drains a take's change set for the index, and a pass then leaves its store as a whole pass would. The case
  // a seed from the saved files can't start is left out, as devices-cases.test.ts leaves it (W14).
  for (const [name, run] of SCENARIOS) {
    if (name.startsWith('after a value takes children, loses them, and is shared')) continue
    it(`leaves the store as a whole pass would: ${name}, taken from another computer`, async () => {
      await withDevices(async (a, b) => {
        const taker = await heldOn(b.ctx.db, false)
        try {
          run(a.ctx, () => {
            a.clock.now += 60_000
            settled(a)
            exchange([a, b])
            taker.drain()
          })
          await taker.pass()
          expect(taker.differences(name)).toBe('')
        } finally {
          taker.close()
        }
      })
    })
  }

  /**
   * A recipe under Home, a soup under it and a step under that, each a
   * document whose path reads the two above it.
   */
  function recipes(ctx: Ctx, db: Database) {
    const recipe = createBlock(ctx, 'Receitas de inverno para a família', null, HOME_W, positionAfterLast(db, HOME_W)).block.id
    const soup = createBlock(ctx, 'Sopa de legumes com feijão', null, recipe, positionAfterLast(db, recipe)).block.id
    const step = createBlock(ctx, 'Cortar as cenouras em cubos', null, soup, positionAfterLast(db, soup)).block.id
    return { recipe, soup, step }
  }

  /** Each rule of the reach (§1's table), on a write that needs it, and what it embeds or drops at least. */
  const RULES: Array<[name: string, write: (ctx: Ctx, db: Database, at: ReturnType<typeof recipes>) => void, embedded: number, removed: number]> = [
    ['a block renamed: the rows one and two levels under it', (ctx, _db, at) => updateBlock(ctx, at.recipe, 'Receitas de verão', null), 3, 0],
    [
      'a block moved: the rows one level under it',
      (ctx, db, at) => movePlacement(ctx, placementOf(db, at.soup, at.recipe), HOME_W, positionAfterLast(db, HOME_W)),
      2,
      0,
    ],
    // The holder's document reads the node's text, before its labels follow.
    ['a node a value names, renamed: the holders', (ctx) => updateBlock(ctx, TODO_W, 'To do', null, { labels: 'later' }), 1, 0],
    // Under Tags every row is schema.
    [
      'a block moved under Tags: every row under it',
      (ctx, db, at) => movePlacement(ctx, placementOf(db, at.recipe, HOME_W), TAGS_W, positionAfterLast(db, TAGS_W)),
      0,
      3,
    ],
    // A year, its rows a month and a day. No gesture places a row there
    // (EA12a): an edit made in Emacs does, which a reload writes so.
    [
      'a block moved under the Calendar: every row under it',
      (_ctx, db, at) =>
        db
          .prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
          .run(DAYS_BLOCK_ID, positionAfterLast(db, DAYS_BLOCK_ID), placementOf(db, at.recipe, HOME_W)),
      0,
      3,
    ],
  ]
  for (const [name, write, embedded, removed] of RULES) {
    it(`reaches what it changed: ${name}`, async () => {
      const s = await session()
      try {
        const at = recipes(s.ctx, s.db)
        s.drain()
        await s.pass()
        expect(s.differences('made')).toBe('')
        write(s.ctx, s.db, at)
        s.drain()
        const result = await s.pass()
        expect(s.differences(name)).toBe('')
        expect(result.embedded).toBeGreaterThanOrEqual(embedded)
        expect(result.removed).toBeGreaterThanOrEqual(removed)
      } finally {
        s.close()
      }
    })
  }

  /**
   * A film whose `summary` holds a typed value, a node with no row of its
   * own, with a row under it: the row's pages above it are the value and
   * then the film (docs/plans/values-as-places.md).
   */
  const FILM = id(21)
  const SUMMARY = id(22)
  const SCENE = id(23)
  const SUMMARY_DEF = id(24)
  /** A second film whose `summary` holds the same value. */
  const SECOND = id(25)
  const VALUE_SOURCE =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
    `*** A film\n${drawer(FILM)}` +
    `**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n` +
    `***** [[id:${SUMMARY_DEF}][summary]]\n` +
    `****** A slow first act\n${drawer(SUMMARY)}` +
    `******* the kitchen scene at dawn\n${drawer(SCENE)}` +
    `*** A second film\n${drawer(SECOND)}` +
    `**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n` +
    `***** [[id:${SUMMARY_DEF}][summary]]\n` +
    `****** [[id:${SUMMARY}][A slow first act]]\n` +
    `** Tags\n${drawer(TAGS_W)}` +
    `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
    `*** summary\n:PROPERTIES:\n:ID: ${SUMMARY_DEF}\n:CREATED: ${STAMP}\n:TYPE: free\n:END:\n`

  for (const [name, renamed, writes] of [
    ['the holder renamed', FILM, 'A short film'],
    ['the value renamed', SUMMARY, 'A quick first act'],
  ] as const) {
    it(`reads the row under a typed value again when ${name}`, async () => {
      const s = await session(VALUE_SOURCE)
      try {
        const text = (block: string) =>
          documentText(present(listSemanticDocuments(s.ctx).find((d) => d.blockId === block)), 'full')
        // Made: the row's document reads the value and the film above it.
        expect(text(SCENE)).toBe('A film › A slow first act\nthe kitchen scene at dawn')
        expect(s.differences('made')).toBe('')
        updateBlock(s.ctx, renamed, writes, null)
        s.drain()
        const embedded = fakeEmbedder()
        await s.pass(embedded.embed)
        expect(embedded.embedded).toContain(text(SCENE))
        expect(embedded.embedded.some((t) => t.includes(writes) && t.endsWith('the kitchen scene at dawn'))).toBe(true)
        expect(s.differences(name)).toBe('')
      } finally {
        s.close()
      }
    })
  }

  it('reads the row under a typed value again when its first holder lets it go', async () => {
    const s = await session(VALUE_SOURCE)
    try {
      const text = () => documentText(present(listSemanticDocuments(s.ctx).find((d) => d.blockId === SCENE)), 'full')
      expect(text()).toBe('A film › A slow first act\nthe kitchen scene at dawn')
      const held = s.db
        .prepare('SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?')
        .pluck()
        .get(FILM, SUMMARY) as string
      removeValue(s.ctx, held, false)
      s.drain()
      const embedded = fakeEmbedder()
      await s.pass(embedded.embed)
      expect(text()).toBe('A second film › A slow first act\nthe kitchen scene at dawn')
      expect(embedded.embedded).toContain(text())
      expect(s.differences('let go')).toBe('')
    } finally {
      s.close()
    }
  })

  it('reaches the row under a typed value when its holder moves under Tags and out again', async () => {
    const s = await session(VALUE_SOURCE)
    try {
      const away = movePlacement(s.ctx, placementOf(s.db, FILM, HOME_W), TAGS_W, positionAfterLast(s.db, TAGS_W))
      s.drain()
      expect((await s.pass()).removed).toBeGreaterThanOrEqual(1)
      expect(s.differences('under Tags')).toBe('')
      expect(present(s.store.hashesOf([SCENE]).get(SCENE)).live).toBe(false)
      movePlacement(s.ctx, away.id, HOME_W, positionAfterLast(s.db, HOME_W))
      s.drain()
      await s.pass()
      expect(s.differences('back')).toBe('')
      expect(present(s.store.hashesOf([SCENE]).get(SCENE)).live).toBe(true)
    } finally {
      s.close()
    }
  })

  it('reaches every row under a block moved back out of Tags', async () => {
    const s = await session()
    try {
      const at = recipes(s.ctx, s.db)
      const away = movePlacement(s.ctx, placementOf(s.db, at.recipe, HOME_W), TAGS_W, positionAfterLast(s.db, TAGS_W))
      s.drain()
      await s.pass()
      expect(s.differences('under Tags')).toBe('')
      movePlacement(s.ctx, away.id, HOME_W, positionAfterLast(s.db, HOME_W))
      s.drain()
      expect((await s.pass()).embedded).toBeGreaterThanOrEqual(3)
      expect(s.differences('back')).toBe('')
    } finally {
      s.close()
    }
  })

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)
  it(`leaves the store as a whole pass would along a random walk of ${STEPS} steps`, async () => {
    const s = await session()
    try {
      const random = seeded(Number(process.env['ALEPH_WALK_SEED'] ?? 0xea9))
      const { ops, at, pick } = walkOps(s.ctx, random)
      const live = () =>
        s.db
          .prepare("SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) AND id NOT LIKE '00000000-0000-0000-0000-%' ORDER BY rowid")
          .pluck()
          .all() as string[]
      ops.push(
        () => { trashBlock(s.ctx, pick(live())) },
        () => setTagExtends(s.ctx, NOTE_TAG, random() < 0.5 ? [] : ['task']),
        () => { renameTag(s.ctx, pick(['idea', 'thought']), pick(['idea', 'thought'])) },
        () => updatePropertyDefinition(s.ctx, STATUS, { name: pick(['status', 'state']) }),
      )
      for (at.n = 0; at.n < STEPS; at.n++) {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
        s.drain()
        // A pass takes the change sets of a few steps, as one follows a few saves.
        if (random() < 0.4) {
          await s.pass()
          const diff = s.differences(`step ${at.n}`)
          expect(diff).toBe('')
        }
      }
      await s.pass()
      expect(s.differences('at the end')).toBe('')
    } finally {
      s.close()
    }
  }, 300_000)

  it('reads and embeds one document for a word typed in a row, however large the workspace', async () => {
    const counts: Array<{ read: number; embedded: number }> = []
    for (const extra of [0, 2000]) {
      const s = await session()
      try {
        const home = '00000000-0000-0000-0000-000000000008'
        for (let i = 0; i < extra; i++) createBlock(s.ctx, `Row ${i} of many`, null, home, positionAfterLast(s.db, home))
        s.drain()
        await s.pass()
        const row = createBlock(s.ctx, 'A row', null, home, positionAfterLast(s.db, home)).block.id
        s.drain()
        await s.pass()
        updateBlock(s.ctx, row, 'A row with a word', null)
        s.drain()
        const { read, embedded } = await s.pass()
        counts.push({ read, embedded })
        expect(s.differences('typed')).toBe('')
      } finally {
        s.close()
      }
    }
    expect(counts).toEqual([
      { read: 1, embedded: 1 },
      { read: 1, embedded: 1 },
    ])
  })
})

describe('the whole pass a worker owes as it starts', () => {
  const none = { fresh: false, left: null, documentsChanged: false, rebuilt: false, crashed: false }
  it('builds a store made or emptied now', () => {
    expect(wholeOwed({ ...none, fresh: true })).toEqual({ kind: 'build', from: 0 })
    expect(wholeOwed({ ...none, fresh: true, left: { kind: 'check', from: 40 } })).toEqual({ kind: 'build', from: 0 })
  })
  it('checks every vector after a rebuild, a crash or new document rules', () => {
    for (const cause of ['rebuilt', 'crashed', 'documentsChanged'] as const) {
      expect(wholeOwed({ ...none, [cause]: true })).toEqual({ kind: 'check', from: 0 })
      expect(wholeOwed({ ...none, [cause]: true, left: { kind: 'build', from: 40 } })).toEqual({ kind: 'build', from: 0 })
    }
  })
  it('resumes the one a quit left, or owes none', () => {
    expect(wholeOwed({ ...none, left: { kind: 'build', from: 40 } })).toEqual({ kind: 'build', from: 40 })
    expect(wholeOwed(none)).toBeNull()
  })
})
