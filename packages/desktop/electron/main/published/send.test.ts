// Publish, Publish changes and Unpublish against a real instance, the
// scratch one (docs/plans/n4-publish.md, 4.5 and step 8): Ana's reading list,
// a node and its 39 rows, published by a test computer's identity. The
// instance's own reads say what it stores, and a `fetch` of the test's own
// counts the writes, fails one, or changes one in flight. Every identity,
// handle and text is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { checkSignedBlock, checkSignedNodeRelease, publishedBlock, signBlock, stampOf } from '@aleph/identity'
import { generateKeyBetween, present, type PublicKeyHex, type SignedProfile, type WriteBlocksBody } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { BOOKS, CARD, LIST, NOTES, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { readCard } from '../identity/profile.js'
import { personOf, setUp, sharedWorld, type TestComputer } from '../identity/test-support.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { claim } from './account.js'
import { clientFor, type PublishClient } from './client.js'
import { unpublishPlan } from './dialog.js'
import { refreshReceipts, send, unpublish, type Sender } from './send.js'
import { openPublishedDb, readJournal, readMembers, readReceipts, readRoots, setMembers, startJournal } from './store.js'

/** The node and its 39 rows. */
const ALL = [LIST, ...BOOKS, ...NOTES]

let open: ScratchInstance
/** An instance that takes 15 items a write, so the node's 40 blocks are three writes. */
let small: ScratchInstance
/** An instance that takes requests of 3,000 bytes at most, so a long row is too large for it. */
let tiny: ScratchInstance
const roots: string[] = []
let handles = 0

beforeAll(async () => {
  open = await startScratchInstance({ registration: 'open' })
  small = await startScratchInstance({ registration: 'open', maxItemsPerWrite: 15 })
  tiny = await startScratchInstance({ registration: 'open', maxRequestBytes: 3000 })
}, 60_000)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(async () => {
  await open.stop()
  await small.stop()
  await tiny.stop()
})

/** One write the instance was sent, as it went, and its answer's status (0 when it never arrived). */
interface Write {
  body: WriteBlocksBody
  status: number
}

/** What the test's `fetch` does with the next write before it goes: nothing, fail it, or send another body in its place. */
type Hook = (n: number, body: WriteBlocksBody) => Promise<'fail' | WriteBlocksBody | undefined> | 'fail' | WriteBlocksBody | undefined

interface World {
  on: Sender
  ctx: Ctx
  /** The workspace's index. */
  db: Database
  person: PublicKeyHex
  client: PublishClient
  computer: TestComputer
  writes: Write[]
  hook: { next: Hook | null }
}

/** A `fetch` that keeps each write to `/v1/blocks` in `writes`, and lets `hook` fail it or change it. */
function recording(writes: Write[], hook: { next: Hook | null }): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (init?.method !== 'POST' || !url.endsWith('/v1/blocks')) return fetch(input, init)
    // The client sends its body as JSON text.
    const write: Write = { body: JSON.parse(init.body as string) as WriteBlocksBody, status: 0 }
    writes.push(write)
    const told = await hook.next?.(writes.length, write.body)
    if (told === 'fail') throw new TypeError('fetch failed')
    const answer = await fetch(input, told === undefined ? init : { ...init, body: JSON.stringify(told) })
    write.status = answer.status
    return answer
  }
}

/**
 * `test` in a world of its own on `instance`: a computer with an identity
 * that holds a handle there, Ana's reading list as its workspace, and an
 * empty cache. `clock` is the app's.
 */
async function inWorld(instance: ScratchInstance, test: (w: World) => Promise<void>, clock: () => number = Date.now): Promise<void> {
  const computer = sharedWorld(roots, clock).computer('ana-desk')
  await setUp(computer)
  const person = personOf(computer)
  const writes: Write[] = []
  const hook: World['hook'] = { next: null }
  const client = clientFor(instance.domain, recording(writes, hook))
  handles += 1
  const claimed = await claim(client, computer.service, `ana-${handles}`, Date.now())
  if (!claimed.ok) throw new Error(`the claim answered ${claimed.reason}`)
  const dir = mkdtempSync(join(tmpdir(), 'aleph-published-send-'))
  roots.push(dir)
  const cache = openPublishedDb(dir)
  try {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      const on: Sender = { db: cache, getCtx: () => ctx, identity: computer.service, client, author: person, clock }
      await test({ on, ctx, db, person, client, computer, writes, hook })
    })
  } finally {
    cache.close()
  }
}

const markOf = (db: Database, id: string): string | null => db.prepare('SELECT published FROM blocks WHERE id = ?').pluck().get(id) as string | null
const parentOf = (db: Database, id: string): string => db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().get(id) as string
const idsIn = (write: Write | undefined): { publish: string[]; unpublish: string[] } => ({
  publish: (write?.body.publish ?? []).map((signed) => signed.block.id),
  unpublish: (write?.body.unpublish ?? []).map((signed) => signed.tombstone.id),
})

/** What the instance answers for each of `ids`: `ok` for a block it serves, else its code. */
async function answers(w: World, ids: readonly string[]): Promise<string[]> {
  const out: string[] = []
  for (const id of ids) {
    const read = await w.client.readBlock({ params: { author: w.person, id } })
    out.push(read.ok ? 'ok' : read.code)
  }
  return out
}

const each = (answer: string, count: number): string[] => Array.from({ length: count }, () => answer)

/** A clock held at a second of today, so two calls fall within it. */
const heldAt =
  (at: number): (() => number) =>
  () =>
    at
const aSecond = (): number => Math.floor(Date.now() / 1000) * 1000

describe('publish', () => {
  it('**a node and its 39 rows are stored by one request, the instance’s readTree answers all 40, and each passes checkSignedBlock**', async () => {
    await inWorld(open, async (w) => {
      const sent = await send(w.on, LIST)

      expect(sent).toMatchObject({ ok: true, value: { fresh: 40, changed: 0, requests: 1 } })
      expect(w.writes).toHaveLength(1)
      expect(idsIn(w.writes[0]).publish).toHaveLength(40)
      const tree = await w.client.readTree({ params: { author: w.person, id: LIST } })
      if (!tree.ok) throw new Error(`readTree answered ${tree.code}`)
      expect(tree.value.truncated).toBe(false)
      expect(tree.value.blocks.map((signed) => signed.block.id).sort()).toEqual([...ALL].sort())
      for (const signed of tree.value.blocks) expect(checkSignedBlock(signed, { removals: [] }), signed.block.id).toMatchObject({ ok: true })
      expect(markOf(w.db, LIST)).toBe(open.domain)
      expect(readMembers(w.on.db, LIST)).toHaveLength(40)
      expect(readRoots(w.on.db)).toMatchObject([{ root: LIST, state: 'in-step', title: 'Reading list' }])
    })
  })

  it('**a request the instance refuses stores nothing, and no mark is written**', async () => {
    await inWorld(open, async (w) => {
      // The node's own block is changed after it was signed, wherever it goes, so its signature no longer holds.
      w.hook.next = (_, body) => ({
        ...body,
        publish: (body.publish ?? []).map((signed) =>
          signed.block.id === LIST ? { ...signed, block: { ...signed.block, content: `${signed.block.content}, changed in flight` } } : signed,
        ),
      })

      const sent = await send(w.on, LIST)

      expect(sent).toMatchObject({ ok: false, reason: 'bad-signature', domain: open.domain })
      expect(w.writes).toHaveLength(1)
      expect(await answers(w, ALL)).toEqual(each('not-found', 40))
      expect(markOf(w.db, LIST)).toBeNull()
      expect((await readReceipts(w.on.db, { domain: open.domain, author: w.person })).size).toBe(0)
      expect(readMembers(w.on.db, LIST)).toEqual([])
      expect(readRoots(w.on.db)).toEqual([])
      expect(readJournal(w.on.db)).toEqual([])
    })
  })

  it('sends no write a second time when nothing changed', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)

      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 0, changed: 0, gone: 0, requests: 0 } })
      expect(w.writes).toHaveLength(1)
      expect(markOf(w.db, LIST)).toBe(open.domain)
    })
  })

  it('sends nothing on a second send after a word typed and taken back', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)
      const note = present(NOTES[4])
      const before = w.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(note) as string

      updateBlock(w.ctx, note, `${before}, read twice`, null, { at: Date.now() + 60_000 })
      updateBlock(w.ctx, note, before, null, { at: Date.now() + 120_000 })

      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 0, changed: 0, gone: 0, requests: 0 } })
      expect(w.writes).toHaveLength(1)
    })
  })

  it('sends a changed row alone, a row added with its parent, and a row taken out as a request to unpublish with its parent', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)

      w.db.prepare('UPDATE blocks SET content = ?, updated_at = updated_at + 60000 WHERE id = ?').run('Note 5, read twice', NOTES[4])
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1, fresh: 0 } })
      expect(idsIn(w.writes.at(-1))).toEqual({ publish: [NOTES[4]], unpublish: [] })

      const book = present(BOOKS[5])
      const last = w.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(book) as string
      const added = createBlock(w.ctx, 'A note added later', null, book, generateKeyBetween(last, null)).block.id
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 1, changed: 1 } })
      // The book goes before its new row, in the outline's order.
      expect(idsIn(w.writes.at(-1))).toEqual({ publish: [book, added], unpublish: [] })

      const out = present(NOTES[10])
      const holder = parentOf(w.db, out)
      trashBlock(w.ctx, out)
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1, gone: 1 } })
      expect(idsIn(w.writes.at(-1))).toEqual({ publish: [holder], unpublish: [out] })
      expect(await answers(w, [out, added, NOTES[4] ?? ''])).toEqual(['unpublished', 'ok', 'ok'])
    })
  })

  describe('the release record', () => {
    const numbers = (w: World) =>
      w.writes.map((write) => (write.body.releases ?? []).map(({ record }) => [record.id, record.number, record.announced_at === record.released_at]))
    const held = async (w: World) => {
      const read = await w.client.readRelease({ params: { author: w.person, id: LIST } })
      return read.ok ? read.value.record : read.code
    }
    const retitle = (w: World, content: string): void => {
      w.db.prepare('UPDATE blocks SET content = ?, updated_at = updated_at + 60000 WHERE id = ?').run(content, NOTES[4])
    }

    it('**goes with each release, numbered one more than the last, at the time of its blocks, and the instance serves the latest**', async () => {
      await inWorld(open, async (w) => {
        const first = await send(w.on, LIST)
        const signed = await w.client.readRelease({ params: { author: w.person, id: LIST } })
        if (!signed.ok || !first.ok) throw new Error('nothing was released')
        expect(checkSignedNodeRelease(signed.value, { removals: [] })).toMatchObject({ ok: true, author: w.person })
        expect(signed.value.record).toMatchObject({ number: 1, announced_at: first.value.publishedAt, released_at: first.value.publishedAt })

        retitle(w, 'Note 5, read twice')
        await send(w.on, LIST)
        // Nothing changed, so there is no third release.
        await send(w.on, LIST)

        expect(numbers(w)).toEqual([[[LIST, 1, true]], [[LIST, 2, true]]])
        expect(await held(w)).toMatchObject({ number: 2 })
      })
    })

    it('**made quietly keeps the time of the last announced release, and the next announced one takes its own**', async () => {
      await inWorld(open, async (w) => {
        const first = await send(w.on, LIST)
        const at = first.ok ? first.value.publishedAt : null
        retitle(w, 'Note 5, read twice')
        await send(w.on, LIST, { quiet: true })
        expect(await held(w)).toMatchObject({ number: 2, announced_at: at })
        retitle(w, 'Note 5, read three times')
        const third = await send(w.on, LIST)
        expect(await held(w)).toMatchObject({ number: 3, announced_at: third.ok ? third.value.publishedAt : null })
        expect(numbers(w)).toEqual([[[LIST, 1, true]], [[LIST, 2, false]], [[LIST, 3, true]]])
      })
    })

    it('rises within one second too, when all a release does is take a row away', async () => {
      await inWorld(
        open,
        async (w) => {
          await send(w.on, LIST)
          retitle(w, 'Note 5, read twice')
          await send(w.on, LIST)
          trashBlock(w.ctx, present(NOTES[10]))
          expect(await send(w.on, LIST)).toMatchObject({ ok: true })
          expect(await held(w)).toMatchObject({ number: 3 })
          expect(w.writes.map((write) => write.status)).toEqual([200, 200, 200])
        },
        heldAt(aSecond()),
      )
    })

    it('goes in the last of several writes, with the node itself', async () => {
      await inWorld(small, async (w) => {
        await send(w.on, LIST)
        expect(numbers(w)).toEqual([[], [], [[LIST, 1, true]]])
        expect(idsIn(w.writes[2]).publish).toContain(LIST)
      })
    })

    it('keeps its number for a release that never arrived and is tried again', async () => {
      await inWorld(open, async (w) => {
        await send(w.on, LIST)
        retitle(w, 'Note 5, read twice')
        w.hook.next = () => 'fail'
        expect(await send(w.on, LIST)).toMatchObject({ ok: false, reason: 'unreachable' })
        w.hook.next = null
        expect(await held(w)).toMatchObject({ number: 1 })
        await send(w.on, LIST)
        expect(await held(w)).toMatchObject({ number: 2 })
      })
    })

    it('goes alone for a node that was public before there were records', async () => {
      await inWorld(open, async (w) => {
        w.hook.next = (_, { releases: _none, ...body }) => body
        await send(w.on, LIST)
        w.hook.next = null
        expect(await held(w)).toBe('not-found')

        expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 0, changed: 0, requests: 1 } })
        expect(idsIn(w.writes.at(-1))).toEqual({ publish: [], unpublish: [] })
        expect(await held(w)).toMatchObject({ number: 1 })
      })
    })

    it('counts from 1 again for a node unpublished and published again', async () => {
      await inWorld(open, async (w) => {
        await send(w.on, LIST)
        retitle(w, 'Note 5, read twice')
        await send(w.on, LIST)
        await unpublish(w.on, LIST)
        expect(await held(w)).toBe('unpublished')
        await send(w.on, LIST)
        expect(await held(w)).toMatchObject({ number: 1 })
      })
    })

    it('is left out for an instance of a version before the records, which still takes the blocks', async () => {
      await inWorld(open, async (w) => {
        const before: PublishClient = {
          ...w.client,
          listReleases: () => Promise.resolve({ ok: false, code: 'not-found', message: 'Nothing is here.', status: 404 }),
        }
        expect(await send({ ...w.on, client: before }, LIST)).toMatchObject({ ok: true, value: { fresh: 40 } })
        expect(numbers(w)).toEqual([[]])
      })
    })
  })

  // The second book and the three notes under it, shared after the list went public. A second computer's cache knows none of the node's rows.
  const SECOND = present(BOOKS[1])
  const SHARED = [SECOND, ...[NOTES[3], NOTES[4], NOTES[5]].map((id) => present(id))]
  const noCache = async (w: World): Promise<void> => {
    await setMembers(w.on.db, LIST, [])
    w.on.db.prepare('DELETE FROM roots').run()
  }

  it.each([
    ['the computer that published it', async () => {}],
    ['a computer that never read it', noCache],
  ])('takes down a node shared since, and its rows, at the next release from %s', async (_from, before) => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)
      moveHomeToShared(w.ctx, SECOND)
      await before(w)
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { gone: 4, fresh: 0 } })
      expect(idsIn(w.writes.at(-1)).unpublish.sort()).toEqual([...SHARED].sort())
      expect(await answers(w, SHARED)).toEqual(each('unpublished', 4))
      expect(await answers(w, [LIST, present(BOOKS[0])])).toEqual(['ok', 'ok'])
    })
  })

  it('takes down a node shared since when a computer that never read the list unpublishes it', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)
      moveHomeToShared(w.ctx, SECOND)
      await noCache(w)
      expect(await unpublish(w.on, LIST)).toMatchObject({ ok: true })
      expect(await answers(w, ALL)).toEqual(each('unpublished', 40))
    })
  })

  it('sends no request to unpublish for a row another published node also holds', async () => {
    await inWorld(open, async (w) => {
      const shared = present(NOTES[12])
      const book = parentOf(w.db, shared)
      await send(w.on, LIST)
      w.db
        .prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (lower(hex(randomblob(16))), ?, ?, 'a0', 0)")
        .run(shared, CARD)
      // The library card is named only inside a code block, whose text goes whole, so its going public changes no other body.
      expect(await send(w.on, CARD)).toMatchObject({ ok: true, value: { fresh: 1 } })

      w.db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(shared, book)
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1, gone: 0 } })

      expect(idsIn(w.writes.at(-1))).toEqual({ publish: [book], unpublish: [] })
      expect(await answers(w, [shared])).toEqual(['ok'])
    })
  })

  it('unpublishes a row taken out of a node when the other node that holds it is published on another instance', async () => {
    await inWorld(open, async (w) => {
      const shared = present(NOTES[12])
      const book = parentOf(w.db, shared)
      await send(w.on, LIST)
      w.db
        .prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (lower(hex(randomblob(16))), ?, ?, 'a0', 0)")
        .run(shared, CARD)
      // The library card goes public on a second instance: it keeps a copy there, and none on the first.
      const second = clientFor(small.domain, recording([], { next: null }))
      handles += 1
      const claimed = await claim(second, w.computer.service, `ana-${handles}`, Date.now())
      if (!claimed.ok) throw new Error(`the claim answered ${claimed.reason}`)
      expect(await send({ ...w.on, client: second }, CARD)).toMatchObject({ ok: true, value: { fresh: 2 } })

      w.db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(shared, book)
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1, gone: 1 } })

      expect(idsIn(w.writes.at(-1))).toEqual({ publish: [book], unpublish: [shared] })
      expect(await answers(w, [shared])).toEqual(['unpublished'])
      const there = await second.readBlock({ params: { author: w.person, id: shared } })
      expect(there.ok).toBe(true)
    })
  })

  it('counts in the Unpublish dialog only the rows another node keeps public on the same instance', async () => {
    await inWorld(open, async (w) => {
      const shared = present(NOTES[12])
      await send(w.on, LIST)
      w.db
        .prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (lower(hex(randomblob(16))), ?, ?, 'a0', 0)")
        .run(shared, CARD)
      const second = clientFor(small.domain, recording([], { next: null }))
      handles += 1
      const claimed = await claim(second, w.computer.service, `ana-${handles}`, Date.now())
      if (!claimed.ok) throw new Error(`the claim answered ${claimed.reason}`)
      await send({ ...w.on, client: second }, CARD)

      expect(await unpublishPlan(w.on, LIST)).toMatchObject({ ok: true, value: { nodes: 40, kept: 0, keptBy: null } })
    })
  })

  it('carries the card in the first write, and readAuthor then answers it', async () => {
    await inWorld(open, async (w) => {
      expect(await w.computer.service.setName('Ana Lima')).toEqual({ ok: true })
      const card = readCard(w.computer.dir, w.person, [])
      w.on.card = (): SignedProfile | null => card

      await send(w.on, LIST)
      w.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Note 2, read twice', NOTES[1])
      await send(w.on, LIST)

      expect(w.writes[0]?.body.profile).toEqual(card)
      expect(w.writes[1]?.body.profile).toBeUndefined()
      expect(await w.client.readAuthor({ params: { author: w.person } })).toMatchObject({ ok: true, value: { profile: { profile: { name: 'Ana Lima' } } } })
    })
  })
})

describe('unpublish', () => {
  it('**leaves every address of the node answering unpublished, and clears the mark only after the instance answered**', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)
      let markWhileSent: string | null | undefined
      w.hook.next = () => {
        markWhileSent = markOf(w.db, LIST)
        return undefined
      }

      const down = await unpublish(w.on, LIST)

      expect(down).toMatchObject({ ok: true, value: { unpublished: 40, requests: 1 } })
      expect(idsIn(w.writes.at(-1)).unpublish.at(-1)).toBe(LIST)
      expect(markWhileSent).toBe(open.domain)
      expect(markOf(w.db, LIST)).toBeNull()
      expect(await answers(w, ALL)).toEqual(each('unpublished', 40))
      expect(readRoots(w.on.db)).toEqual([])
      expect((await readReceipts(w.on.db, { domain: open.domain, author: w.person })).size).toBe(0)
    })
  })

  it('keeps the mark and every address when the instance can’t be reached', async () => {
    await inWorld(open, async (w) => {
      await send(w.on, LIST)
      w.hook.next = () => 'fail'

      expect(await unpublish(w.on, LIST)).toMatchObject({ ok: false, reason: 'unreachable' })

      expect(markOf(w.db, LIST)).toBe(open.domain)
      expect(await answers(w, ALL)).toEqual(each('ok', 40))
    })
  })
})

describe('a call of several writes', () => {
  it('sends the node’s 40 blocks as three writes, with the node itself in the last', async () => {
    await inWorld(small, async (w) => {
      expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 40, requests: 3 } })

      expect(w.writes.map((write) => idsIn(write).publish.length)).toEqual([15, 15, 10])
      expect(idsIn(w.writes[2]).publish.at(-1)).toBe(LIST)
      expect(w.writes.slice(0, 2).flatMap((write) => idsIn(write).publish)).not.toContain(LIST)
      expect(await answers(w, ALL)).toEqual(each('ok', 40))
      expect(readJournal(w.on.db)).toEqual([])
      expect(markOf(w.db, LIST)).toBe(small.domain)
    })
  })

  it('takes back at once what a call stored when its second write fails, and leaves no journal row', async () => {
    await inWorld(small, async (w) => {
      w.hook.next = (n) => (n === 2 ? 'fail' : undefined)

      const answer = await send(w.on, LIST)
      expect(answer).toMatchObject({ ok: false, reason: 'unreachable' })
      // Taken back, so nothing of it is public and the window may say so.
      expect(answer).not.toHaveProperty('partial')

      const first = idsIn(w.writes[0]).publish
      expect(idsIn(w.writes[2])).toEqual({ publish: [], unpublish: first })
      expect(await answers(w, first)).toEqual(each('unpublished', 15))
      expect((await answers(w, ALL)).filter((answer) => answer === 'ok')).toEqual([])
      expect(readJournal(w.on.db)).toEqual([])
      expect(markOf(w.db, LIST)).toBeNull()
    })
  })

  it('keeps a journal row when every write after the first fails, and the next refreshReceipts with the network back settles it', async () => {
    await inWorld(small, async (w) => {
      w.hook.next = (n) => (n >= 2 ? 'fail' : undefined)

      // The instance keeps the first write, so the window says the publish stopped part-way.
      expect(await send(w.on, LIST)).toMatchObject({ ok: false, reason: 'unreachable', partial: true })
      const first = idsIn(w.writes[0]).publish
      expect(readJournal(w.on.db)).toMatchObject([{ root: LIST, kind: 'publish', ids: first }])
      expect(await answers(w, first)).toEqual(each('ok', 15))

      w.hook.next = null
      expect(await refreshReceipts(w.on)).toEqual({ ok: true, value: null })

      expect(readJournal(w.on.db)).toEqual([])
      expect(await answers(w, first)).toEqual(each('unpublished', 15))
      expect((await answers(w, ALL)).filter((answer) => answer === 'ok')).toEqual([])
      expect(markOf(w.db, LIST)).toBeNull()
    })
  })

  it('answers cancelled to a cancel between two writes, and settles the journal', async () => {
    await inWorld(small, async (w) => {
      const stop = new AbortController()
      // The first write goes, and the cancel lands while the instance answers it.
      w.hook.next = (n) => {
        if (n === 1) stop.abort()
        return undefined
      }

      expect(await send(w.on, LIST, { signal: stop.signal })).toMatchObject({ ok: false, reason: 'cancelled' })

      const first = idsIn(w.writes[0]).publish
      expect(w.writes).toHaveLength(2)
      expect(idsIn(w.writes[1])).toEqual({ publish: [], unpublish: first })
      expect(await answers(w, first)).toEqual(each('unpublished', 15))
      expect(readJournal(w.on.db)).toEqual([])
      expect(markOf(w.db, LIST)).toBeNull()
    })
  })

  it('drops the members a publish had begun to keep when it stopped among its writes of the cache before its node landed', async () => {
    await inWorld(small, async (w) => {
      // The cache's writes run in units, with the call's journal row kept from the first.
      startJournal(w.on.db, { domain: small.domain, author: w.person, root: LIST, kind: 'publish', startedAt: Date.now() })
      await setMembers(w.on.db, LIST, ALL.slice(0, 10))

      expect(await refreshReceipts(w.on)).toEqual({ ok: true, value: null })

      expect(readJournal(w.on.db)).toEqual([])
      expect(readMembers(w.on.db, LIST)).toEqual([])
    })
  })
})

describe('what a refusal names', () => {
  it('names the node in a refusal of a row too large for the instance, with its block limit, and nothing stored', async () => {
    await inWorld(tiny, async (w) => {
      updateBlock(w.ctx, present(BOOKS[0]), 'A line long enough to fill a page, '.repeat(120), null, { at: Date.now() + 60_000 })

      const answer = await send(w.on, LIST)

      expect(answer).toMatchObject({ ok: false, reason: 'too-large', domain: tiny.domain, title: 'Reading list', limit: 1_048_576 })
      expect(answer).not.toHaveProperty('partial')
      expect(markOf(w.db, LIST)).toBeNull()
    })
  })
})

describe('times', () => {
  it('stores two sends within one second, the second one second past the first', async () => {
    const at = aSecond()
    await inWorld(
      open,
      async (w) => {
        expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { publishedAt: stampOf(at) } })
        w.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Note 5, read twice', NOTES[4])

        expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1, publishedAt: stampOf(at + 1000) } })
        expect(w.writes.map((write) => write.status)).toEqual([200, 200])
      },
      heldAt(at),
    )
  })

  it('answers stale once for a block the instance holds at a later time, and the retry is stored', async () => {
    const at = aSecond()
    await inWorld(
      open,
      async (w) => {
        await send(w.on, LIST)
        const note = present(NOTES[4])
        w.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Note 5, read twice', note)
        // Another of Ana's computers publishes its own version of the note a minute later, just before this write arrives.
        const later = at + 60_000
        w.hook.next = async (n) => {
          if (n !== 2) return undefined
          const body = publishedBlock({ id: note, author: w.person, content: 'Note 5, as the laptop has it', createdAt: at, updatedAt: at, publishedAt: later })
          const signed = await w.computer.service.withDeviceKey((seed, signer) => signBlock(body, seed, signer))
          if (!signed.ok) throw new Error('the key did not open')
          expect(await clientFor(open.domain, fetch).writeBlocks({ body: { publish: [signed.value] } })).toMatchObject({ ok: true })
          return undefined
        }

        expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { changed: 1 } })

        expect(w.writes.map((write) => write.status)).toEqual([200, 409, 200])
        const stored = await w.client.readBlock({ params: { author: w.person, id: note } })
        expect(stored).toMatchObject({ ok: true, value: { block: { content: 'Note 5, read twice', published_at: stampOf(later + 1000) } } })
      },
      heldAt(at),
    )
  })

  it('stores a publish within the second of an unpublish on its retry, signed one second past the request to unpublish', async () => {
    const at = aSecond()
    await inWorld(
      open,
      async (w) => {
        await send(w.on, LIST)
        expect(await unpublish(w.on, LIST)).toMatchObject({ ok: true })

        expect(await send(w.on, LIST)).toMatchObject({ ok: true, value: { fresh: 40, publishedAt: stampOf(at + 1000) } })

        expect(w.writes.map((write) => write.status)).toEqual([200, 200, 409, 200])
        expect(w.writes[2]?.body.publish?.[0]?.block.published_at).toBe(stampOf(at))
        expect(w.writes[3]?.body.publish?.[0]?.block.published_at).toBe(stampOf(at + 1000))
        expect(await answers(w, ALL)).toEqual(each('ok', 40))
        expect(markOf(w.db, LIST)).toBe(open.domain)
      },
      heldAt(at),
    )
  })
})

describe('an account the instance lost', () => {
  it('answers no-account from refreshReceipts once the instance starts again with nothing', async () => {
    const lost = await startScratchInstance({ registration: 'open' })
    try {
      await inWorld(lost, async (w) => {
        expect(await refreshReceipts(w.on)).toEqual({ ok: true, value: null })

        await lost.restart({ registration: 'open', wipe: true })

        expect(await refreshReceipts(w.on)).toEqual({ ok: false, reason: 'no-account', domain: lost.domain })
      })
    } finally {
      await lost.stop()
    }
  }, 30_000)
})
