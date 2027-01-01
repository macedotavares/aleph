// The keeper of published nodes against a real instance, the scratch one
// (docs/plans/n4-publish.md, 4.6 and step 9): Ana's reading list published by
// a test computer's identity, the change sets its writes make, drained from
// the index's own record and handed to the keeper as the windows get them,
// and the statements each one costs, counted. A `fetch` of the test's own
// keeps every request the instance was sent. Every identity, handle and text
// is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { makeRemoval, publicKeyOf, seedOf } from '@aleph/identity'
import { TAGS_BLOCK_ID, generateKeyBetween, present, type ChangeSet, type PublicKeyHex } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { counted } from '../../../test-support/counted.js'
import { BEA, BIG, BOOKS, CARD, DAY, EARLIER, HOME, LIST, NOTES, READING_LIST, bigWorkspace, withWorkspace } from '../../../test-support/reading-list.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { ChangeSets } from '../change-sets.js'
import { readKnown } from '../identity/store.js'
import { personOf, seedOfText, setUp, sharedWorld, type TestComputer } from '../identity/test-support.js'
import { getBlockProperties } from '../services/block-properties.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx, WriteLinePort } from '../services/context.js'
import { setNodeCover } from '../services/node-looks.js'
import { setTagColor, tagColorsByName } from '../services/tag-colors.js'
import { addTag } from '../services/tag-edits.js'
import { deleteForGood } from '../services/trash-view.js'
import { trashBlock } from '../services/trash.js'
import { claim } from './account.js'
import { clientFor, type PublishClient } from './client.js'
import { Keeper, type KeeperIdentity, type KeeperOptions } from './keeper.js'
import { send, unpublish, type Sender } from './send.js'
import { openPublishedDb, readMembers, readRoot } from './store.js'

/** The node and its 39 rows. */
const ALL = [LIST, ...BOOKS, ...NOTES]
/** The pause before a read, shortened from 2 seconds so the tests run quickly. */
const PAUSE = 30

let instance: ScratchInstance
const roots: string[] = []
let handles = 0

beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
}, 60_000)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

afterAll(async () => {
  await instance.stop()
})

interface World {
  on: Sender
  ctx: Ctx
  /** The workspace's index. */
  db: Database
  /** The publishing cache, `published.db`. */
  cache: Database
  person: PublicKeyHex
  client: PublishClient
  computer: TestComputer
  /** The sheet's words: the test identity's own, invented with it. */
  words: string[]
  /** Every request the instance was sent, as its method and path. */
  requests: string[]
  /** Each published node the keepers told the windows of as moved to the Trash. */
  left: Array<{ root: string; title: string; windows: readonly number[] }>
  keeper: Keeper
  /** The app's clock, which a test moves. */
  clock: { at: number }
  /** What the writes since the last drain changed, as the windows get it, `device` when another computer's log brought them; null when they changed nothing. */
  drain: (device?: boolean) => ChangeSet | null
  /** `drain`, handed to every keeper as the windows get it. */
  wrote: (device?: boolean) => ChangeSet | null
  /** `set` handed to every keeper. */
  hear: (set: ChangeSet | null) => void
  /** Another keeper on `cache`, hearing the same change sets. */
  keeperOn: (cache: Database) => Keeper
}

/** A `fetch` that keeps each request's method and path in `requests`. */
function recording(requests: string[]): typeof fetch {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    requests.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`)
    return fetch(input, init)
  }
}

/**
 * `test` in a world of its own: a computer with an identity that holds a
 * handle on the scratch instance, `source` as its workspace with its change
 * sets recorded, an empty cache, and a keeper on it.
 */
async function inWorld(test: (w: World) => Promise<void>, source = READING_LIST): Promise<void> {
  const clock = { at: Math.floor(Date.now() / 1000) * 1000 }
  const now = (): number => clock.at
  const computer = sharedWorld(roots, now).computer('ana-desk')
  const words = await setUp(computer)
  const person = personOf(computer)
  const requests: string[] = []
  const client = clientFor(instance.domain, recording(requests))
  handles += 1
  const claimed = await claim(client, computer.service, `ana-keeps-${handles}`, Date.now())
  if (!claimed.ok) throw new Error(`the claim answered ${claimed.reason}`)
  const dir = mkdtempSync(join(tmpdir(), 'aleph-published-keeper-'))
  roots.push(dir)
  const cache = openPublishedDb(dir)
  const listeners = new Set<(set: ChangeSet | null) => void>()
  const hear = (set: ChangeSet | null): void => {
    for (const listener of listeners) listener(set)
  }
  const identity: KeeperIdentity = {
    withDeviceKey: computer.service.withDeviceKey.bind(computer.service),
    learnRemovals: (removals) => computer.service.learnRemovals(removals),
    knownRemovals: () => Promise.resolve(readKnown(computer.dir).removals),
  }
  const keepers: Keeper[] = []
  const left: World['left'] = []
  try {
    await withWorkspace(source, async (ctx, db) => {
      const changes = new ChangeSets(db)
      changes.install()
      changes.drain()
      let seq = 0
      const options = (on: Database): KeeperOptions => ({
        db: on,
        getCtx: () => ctx,
        onChangeSet: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        person: () => person,
        domains: () => [instance.domain],
        clientFor: () => client,
        identity,
        clock: now,
        pauseMs: PAUSE,
        left: (node, windows) => {
          left.push({ ...node, windows })
        },
      })
      const keeperOn = (on: Database): Keeper => {
        const made = new Keeper(options(on))
        keepers.push(made)
        return made
      }
      const drain = (device = false): ChangeSet | null => {
        const body = changes.drain()
        if (body === null) return null
        seq += 1
        return device ? { ...body, seq, from: [], device } : { ...body, seq, from: [] }
      }
      const wrote = (device = false): ChangeSet | null => {
        const set = drain(device)
        hear(set)
        return set
      }
      const on: Sender = { db: cache, getCtx: () => ctx, identity: computer.service, client, author: person, clock: now }
      try {
        await test({ on, ctx, db, cache, person, client, computer, words, requests, left, keeper: keeperOn(cache), clock, drain, wrote, hear, keeperOn })
      } finally {
        for (const keeper of keepers) keeper.stop()
        for (const keeper of keepers) await keeper.idle()
        changes.uninstall()
      }
    })
  } finally {
    cache.close()
  }
}

/** Publishes `root`, or its changes, as the window's call does: the mark's change set heard, then the keeper told the call landed. */
async function publish(w: World, root: string): Promise<ChangeSet | null> {
  const sent = await send(w.on, root)
  if (!sent.ok) throw new Error(`publishing answered ${sent.reason}`)
  const set = w.wrote()
  w.keeper.landed(root)
  await w.keeper.idle()
  return set
}

/** Every id the keeper looks up in a change set (4.6). */
const named = (set: ChangeSet | null): string[] =>
  set === null ? [] : [...set.blocks, ...set.lists.filter((id) => id !== null), ...set.places, ...set.tags, ...set.fields, ...(set.formulas ?? [])]

const lastChildOf = (db: Database, parent: string): string =>
  db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(parent) as string
const textOf = (db: Database, id: string): string => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

describe('the look-up at each change set', () => {
  it('runs no statement on published.db with nothing published', async () => {
    await inWorld(async (w) => {
      updateBlock(w.ctx, present(NOTES[3]), 'Note 4, read again', null)
      createBlock(w.ctx, 'A note added later', null, present(BOOKS[2]), generateKeyBetween(lastChildOf(w.db, present(BOOKS[2])), null))
      const own = w.drain()
      expect(own).not.toBeNull()
      expect(
        counted(w.cache, () => {
          w.hear(own)
        }).runs,
      ).toBe(0)

      // A take from another computer may bring a mark: the one statement it costs reads the index, by id.
      updateBlock(w.ctx, present(NOTES[4]), 'Note 5, from the laptop', null)
      const taken = w.drain(true)
      const looked = counted(w.cache, () => {
        w.hear(taken)
      })
      expect(looked.runs).toBe(1)
      expect(looked.sources[0]).toMatch(/FROM blocks WHERE id IN/)
      expect(w.keeper.changed()).toEqual([])
    })
  })

  it('marks the node changed with one statement for a change set naming a member, and runs none for one naming no member', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')

      updateBlock(w.ctx, present(NOTES[3]), 'Note 4, read again', null)
      const hit = w.drain()
      const marked = counted(w.cache, () => {
        w.hear(hit)
      })
      expect(marked.runs).toBe(1)
      expect(marked.sources[0]).toMatch(/UPDATE roots SET state = 'changed'/)
      expect(w.keeper.stateOf(LIST)).toBe('changed')
      expect(readRoot(w.cache, LIST)?.state).toBe('changed')

      // A row of its own under Home: a link's label that follows a renamed node would be a change to the list.
      createBlock(w.ctx, 'An idea for later', null, HOME, generateKeyBetween(lastChildOf(w.db, HOME), null))
      const miss = w.drain()
      expect(named(miss).some((id) => ALL.includes(id))).toBe(false)
      expect(
        counted(w.cache, () => {
          w.hear(miss)
        }).runs,
      ).toBe(0)

      // A node already changed costs nothing more.
      updateBlock(w.ctx, present(NOTES[5]), 'A line worth keeping, twice', null)
      const again = w.drain()
      expect(
        counted(w.cache, () => {
          w.hear(again)
        }).runs,
      ).toBe(0)
    })
  })

  it('marks the node for a row added under a member, a value changed on a member’s field, and a tag added to a member', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)

      const book = present(BOOKS[3])
      createBlock(w.ctx, 'A note added later', null, book, generateKeyBetween(lastChildOf(w.db, book), null))
      w.wrote()
      expect(w.keeper.stateOf(LIST)).toBe('changed')
      await publish(w, LIST)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')

      // The first book's rating, from 5 to 4, typed in the value's own text: the change set names the book among the holders whose fields changed.
      const rating = present(getBlockProperties(w.ctx, present(BOOKS[0])).find((field) => field.key.toLowerCase() === 'rating'))
      const value = present(present(rating.values)[0])
      updateBlock(w.ctx, present(value.refBlockId), '4', null)
      expect(w.wrote()?.fields).toContain(BOOKS[0])
      expect(w.keeper.stateOf(LIST)).toBe('changed')
      await publish(w, LIST)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')

      addTag(w.ctx, present(BOOKS[4]), 'favourite')
      w.wrote()
      expect(w.keeper.stateOf(LIST)).toBe('changed')
    })
  })
})

describe('the read once writing pauses', () => {
  it('ends in step after the pause when a word typed is taken back', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)
      const note = present(NOTES[4])
      const before = textOf(w.db, note)
      // Typed as the editor types it, which moves the edited time too.
      updateBlock(w.ctx, note, `${before}, read twice`, null, { at: w.clock.at + 60_000 })
      w.wrote()
      expect(w.keeper.stateOf(LIST)).toBe('changed')
      updateBlock(w.ctx, note, before, null, { at: w.clock.at + 120_000 })
      w.wrote()
      expect(w.keeper.stateOf(LIST)).toBe('changed')

      await w.keeper.idle()
      expect(w.keeper.stateOf(LIST)).toBe('in-step')
      expect(readRoot(w.cache, LIST)?.state).toBe('in-step')
      expect(w.keeper.changed()).toEqual([])
    })
  })

  it('ends in step after the pause when a cover is changed on a member, which is no public part', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)

      setNodeCover(w.ctx, present(BOOKS[4]), 'assets/shelf.png')
      w.wrote()
      expect(w.keeper.stateOf(LIST)).toBe('changed')

      await w.keeper.idle()
      expect(w.keeper.stateOf(LIST)).toBe('in-step')
    })
  })

  it('ends changed after the pause when a tag its rows carry takes another colour, and in step again with the first one', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)
      const idOf = (tag: string) =>
        w.db
          .prepare('SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id WHERE p.parent_id = ? AND b.content = ?')
          .pluck()
          .get(TAGS_BLOCK_ID, tag) as string
      const first = present(tagColorsByName(w.db).get('book'))

      setTagColor(w.ctx, idOf('book'), '#3a7bd5')
      // Only the read knows whether the colour reaches the node, so the write itself turns nothing and costs nothing.
      const set = w.drain()
      expect(named(set).some((id) => ALL.includes(id))).toBe(false)
      expect(
        counted(w.cache, () => {
          w.hear(set)
        }).runs,
      ).toBe(0)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')
      await w.keeper.idle()
      expect(w.keeper.stateOf(LIST)).toBe('changed')

      setTagColor(w.ctx, idOf('book'), first)
      w.wrote()
      await w.keeper.idle()
      expect(w.keeper.stateOf(LIST)).toBe('in-step')

      // A tag no published row carries.
      addTag(w.ctx, BEA, 'friend')
      w.wrote()
      await w.keeper.idle()
      setTagColor(w.ctx, idOf('friend'), '#3a7bd5')
      w.wrote()
      await w.keeper.idle()
      expect(w.keeper.stateOf(LIST)).toBe('in-step')
    })
  })

  it('adds a node whose mark arrives by a load as unknown, and a reconcile against the instance settles it', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)
      // The laptop's cache, empty: the mark reaches its index through the files.
      const laptopDir = mkdtempSync(join(tmpdir(), 'aleph-published-keeper-laptop-'))
      roots.push(laptopDir)
      const laptopCache = openPublishedDb(laptopDir)
      try {
        const laptop = w.keeperOn(laptopCache)
        expect(laptop.stateOf(LIST)).toBeNull()
        await laptop.reloaded([LIST])
        expect(laptop.stateOf(LIST)).toBe('unknown')
        expect(readRoot(laptopCache, LIST)?.state).toBe('unknown')

        expect(await laptop.reconcile()).toEqual({ ok: true, value: null })
        await laptop.idle()
        expect(laptop.stateOf(LIST)).toBe('in-step')
        expect(readRoot(laptopCache, LIST)?.state).toBe('in-step')
        expect(new Set(readMembers(laptopCache, LIST))).toEqual(new Set(ALL))
        expect(laptop.handle(instance.domain)).toBe(`ana-keeps-${handles}`)
        laptop.stop()
        await laptop.idle()
      } finally {
        laptopCache.close()
      }
    })
  })

  it('names a node moved to the Trash in-trash, one deleted for good gone, and one whose mark left the file unmarked, and sends nothing for them', async () => {
    await inWorld(async (w) => {
      for (const root of [BEA, CARD, EARLIER]) await publish(w, root)
      w.requests.length = 0

      trashBlock(w.ctx, BEA)
      w.wrote()
      trashBlock(w.ctx, CARD)
      w.wrote()
      deleteForGood(w.ctx, [CARD])
      w.wrote()
      w.db.prepare('UPDATE blocks SET published = NULL WHERE id = ?').run(EARLIER)
      w.wrote()
      await w.keeper.idle()

      expect(w.keeper.stateOf(BEA)).toBe('in-trash')
      expect(w.keeper.stateOf(CARD)).toBe('gone')
      expect(w.keeper.stateOf(EARLIER)).toBe('unmarked')
      expect(w.keeper.left()).toEqual(
        expect.arrayContaining([
          { root: BEA, state: 'in-trash' },
          { root: CARD, state: 'gone' },
          { root: EARLIER, state: 'unmarked' },
        ]),
      )
      expect(w.keeper.changed()).toEqual([])
      expect(w.requests).toEqual([])
    })
  })

  it('tells the window whose own call moved a published node to the Trash, once, and tells nobody of a write no window made', async () => {
    await inWorld(async (w) => {
      for (const root of [BEA, CARD]) await publish(w, root)

      trashBlock(w.ctx, BEA)
      const set = present(w.drain())
      w.hear({ ...set, from: [7] })
      expect(w.left).toEqual([{ root: BEA, title: textOf(w.db, BEA), windows: [7] }])
      expect(w.keeper.stateOf(BEA)).toBe('in-trash')
      w.hear({ ...set, from: [7] })
      trashBlock(w.ctx, CARD)
      w.wrote()
      expect(w.keeper.stateOf(CARD)).toBe('in-trash')
      expect(w.left).toHaveLength(1)
      await w.keeper.idle()
    })
  })

  it('names a day of the Calendar as the window does when it tells a window the day moved to the Trash', async () => {
    await inWorld(async (w) => {
      await publish(w, DAY)
      trashBlock(w.ctx, DAY)
      w.hear({ ...present(w.drain()), from: [7] })
      expect(w.left).toEqual([{ root: DAY, title: 'Thursday, 24 December 2026', windows: [7] }])
      await w.keeper.idle()
    })
  })

  it('reads every published node again, in units, when told to read everything', async () => {
    await inWorld(async (w) => {
      const short = createBlock(w.ctx, 'A short list', null, HOME, generateKeyBetween(lastChildOf(w.db, HOME), null)).block.id
      await publish(w, BIG)
      await publish(w, short)
      w.wrote()
      expect([w.keeper.stateOf(BIG), w.keeper.stateOf(short)]).toEqual(['in-step', 'in-step'])

      let turns = 0
      const line: WriteLinePort = {
        turn<T>(go: () => T): T {
          turns += 1
          return go()
        },
        long: () => Promise.reject(new Error('no large write in this test')),
        busy: false,
        cancel: () => false,
        finish: () => {},
      }
      w.ctx.line = line
      // Asked at the start of every unit of a read after the first.
      let asked = 0
      const watch = w.keeper.watch.bind(w.keeper)
      vi.spyOn(w.keeper, 'watch').mockImplementation(() => {
        const own = watch()
        return {
          ...own,
          touched: (walked) => {
            asked += 1
            return own.touched(walked)
          },
        }
      })

      w.clock.at += 60_000
      w.hear(null)
      await w.keeper.idle()
      expect([readRoot(w.cache, BIG)?.checkedAt, readRoot(w.cache, short)?.checkedAt]).toEqual([w.clock.at, w.clock.at])
      expect([w.keeper.stateOf(BIG), w.keeper.stateOf(short)]).toEqual(['in-step', 'in-step'])
      expect(asked).toBeGreaterThan(0)
      expect(turns).toBeGreaterThan(2 + asked)
    }, bigWorkspace())
  }, 60_000)
})

describe('when the public set changes', () => {
  it('leaves a node changed when a node its row links to is published, and again when that node is unpublished, with no change set naming its rows', async () => {
    await inWorld(async (w) => {
      await publish(w, LIST)
      await publish(w, CARD)

      // The first note links to Bea, outside both: her text travels as a label until she is public.
      const published = await publish(w, BEA)
      expect(named(published).filter((id) => ALL.includes(id))).toEqual([])
      expect([w.keeper.stateOf(LIST), w.keeper.stateOf(CARD), w.keeper.stateOf(BEA)]).toEqual(['changed', 'in-step', 'in-step'])
      await publish(w, LIST)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')

      const went = await unpublish(w.on, BEA)
      expect(went.ok).toBe(true)
      expect(named(w.wrote()).filter((id) => ALL.includes(id))).toEqual([])
      w.keeper.landed(BEA)
      await w.keeper.idle()
      expect([w.keeper.stateOf(LIST), w.keeper.stateOf(CARD), w.keeper.stateOf(BEA)]).toEqual(['changed', 'in-step', null])
      await publish(w, LIST)
      expect(w.keeper.stateOf(LIST)).toBe('in-step')
    })
  })
})

describe('reconcile', () => {
  it('sends a removal the instance lacks and merges one it holds', async () => {
    await inWorld(async (w) => {
      await publish(w, CARD)
      const personSeed = seedOf(w.words.join(' '))
      if (!(personSeed instanceof Uint8Array)) throw new Error('the sheet made no seed')
      const givenAway = publicKeyOf(seedOfText('a laptop Ana gave away'))
      const lost = publicKeyOf(seedOfText('a phone Ana lost'))
      const here = makeRemoval(personSeed, givenAway, w.clock.at - 60_000)
      const there = makeRemoval(personSeed, lost, w.clock.at - 60_000)
      expect(await w.computer.service.learnRemovals([here])).toBe(1)
      const stored = await w.client.removeDevice({ params: { person: w.person, device: lost }, body: there })
      expect(stored.ok).toBe(true)

      expect(await w.keeper.reconcile()).toEqual({ ok: true, value: null })
      const held = await w.client.readDevices({ params: { person: w.person } })
      if (!held.ok) throw new Error(`the instance answered ${held.code}`)
      expect(new Set(held.value.removals.map((removal) => removal.subject))).toEqual(new Set([givenAway, lost]))
      expect(new Set(readKnown(w.computer.dir).removals.map((removal) => removal.subject))).toEqual(new Set([givenAway, lost]))

      // Both sides hold both now: a second reconcile sends no removal.
      w.requests.length = 0
      expect(await w.keeper.reconcile()).toEqual({ ok: true, value: null })
      expect(w.requests.filter((request) => request.startsWith('PUT '))).toEqual([])
    })
  })
})
