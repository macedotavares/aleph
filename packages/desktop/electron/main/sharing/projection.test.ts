// A shared node's text written from its document into the index, and the
// way back for an edit another path made (docs/plans/shared-node.md,
// D14, D42): the write waits 300 ms after the last change, runs in the write
// line's turn as no window, leaves the triggers silent, and records the
// text of each row's write, which the merge of an outside edit starts from.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dirname } from 'node:path'
import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { joinFolder, splitText } from '@aleph/org'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { withIndex } from '../../../test-support/with-index.js'
import { updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { deferredLabelsFrom } from '../services/labels.js'
import { openDatabase } from '../db/index.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { PRIVATE_NODE_LABEL } from '@aleph/shared'
import { LABELS_REST_MS, PROJECTION_WAIT_MS, Projection, labelsOf } from './projection.js'
import { seedFromIndex } from './share.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'
import { FERRY, MAPS, NOTES, PACK, TRIP, TRIP_WORKSPACE, ZONE, testActor } from './test-support.js'
import { watchTouched, type Touched } from './touched.js'

const TEXT = joinFolder(splitText(TRIP_WORKSPACE, ZONE)).text
const roots: string[] = []
const documents: SharedDocument[] = []

afterEach(() => {
  vi.restoreAllMocks()
  for (const document of documents.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function documentAt(peer: bigint): SharedDocument {
  const root = mkdtempSync(join(tmpdir(), 'aleph-projection-'))
  roots.push(root)
  const document = openSharedDocument(join(root, 'doc.db'), peer)
  documents.push(document)
  return document
}

interface Setup {
  ctx: Ctx
  document: SharedDocument
  projection: Projection
  touched: Touched
  /** The waits the projection asked for, each to fire by hand. */
  waits: Array<{ ms: number; then: () => void; cancelled: boolean }>
  /** What ran, in order: the line's turn, the run as no window, the announcement. */
  ran: string[]
  merged: Array<{ peers: string[]; update: Uint8Array }>
  heard: { count: number }
  text: (id: string) => string
  /** Another member's copy of the document, which types and hands its words over. */
  other: SharedDocument
  /** Brings the other member's words into this document, as a record's bytes arrive. */
  takeOther: () => string[]
  /** A projection over the same document and the index `db` opens, as the next start makes. */
  again: (db: Database) => Projection
}

/** The trip plan shared in a fresh index, its document built from it, and a projection over both. */
function shared(ctx: Ctx): Setup {
  const card = testActor(ana, anaDesktop, 'Ana Lima').card()
  if (card === null) throw new Error('the test actor has no card')
  const document = documentAt(1n)
  asSharing(ctx.db, () => {
    moveHomeToShared(ctx, TRIP)
    seedFromIndex(ctx, document, TRIP, card)
  })
  const waits: Setup['waits'] = []
  const ran: string[] = []
  const merged: Setup['merged'] = []
  const heard = { count: 0 }
  const touched = watchTouched(ctx.db, () => {
    heard.count += 1
  })
  touched.install()
  const lined: Ctx = {
    ...ctx,
    line: {
      turn: (go) => {
        ran.push('turn')
        return go()
      },
      long: () => Promise.reject(new Error('no long write here')),
      busy: false,
      cancel: () => false,
      finish: () => undefined,
    },
  }
  const host: ConstructorParameters<typeof Projection>[0] = {
    ctx: () => lined,
    node: TRIP,
    document,
    passing: (fn) => touched.passing(fn),
    asNoWindow: (fn) => {
      ran.push('no window')
      return fn()
    },
    announce: () => ran.push('announce'),
    merged: (peers, update) => merged.push({ peers, update }),
    failed: () => ran.push('failed'),
    wait: (ms, then) => {
      const wait = { ms, then, cancelled: false }
      waits.push(wait)
      return () => {
        wait.cancelled = true
      }
    },
  }
  const projection = new Projection(host)
  const other = documentAt(2n)
  other.take(document.snapshot())
  let seen = document.version()
  return {
    ctx: lined,
    document,
    projection,
    touched,
    waits,
    ran,
    merged,
    heard,
    text: (id) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string,
    other,
    takeOther() {
      const ids = document.take(other.updatesSince(seen))
      seen = document.version()
      return ids
    },
    again: (db) => new Projection({ ...host, ctx: () => ({ ...lined, db }) }),
  }
}

const run = <T>(fn: (setup: Setup) => T): T => withIndex(TEXT, (ctx) => fn(shared(ctx)))

describe('the write from the document into the index', () => {
  it('waits 300 ms after the last change, and starts the wait over at each one', async () => {
    await run(async (s) => {
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      expect(s.waits.map((wait) => wait.ms)).toEqual([PROJECTION_WAIT_MS])
      expect(PROJECTION_WAIT_MS).toBe(300)
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.projection.mark(s.takeOther())
      expect(s.waits.map((wait) => wait.cancelled)).toEqual([true, false])
      // Nothing is written until the wait ends.
      expect(s.text(FERRY)).toBe('Book the ferry')
      expect(s.projection.waiting).toBe(true)
      s.waits[1]?.then()
      await s.projection.flush()
      expect(s.text(FERRY)).toBe('Book the ferry at dawn')
      expect(s.text(PACK)).toBe('Pack the maps and the tent')
      expect(s.projection.waiting).toBe(false)
    })
  })

  it('runs in the write line’s turn, as no window, and tells the windows once', async () => {
    await run(async (s) => {
      s.other.setTextFrom(FERRY, 'Book the *ferry* at dawn', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.ran).toEqual(['turn', 'no window', 'announce'])
      expect(s.text(FERRY)).toBe('Book the *ferry* at dawn')
      // A pass that finds the index as the document reads writes nothing and announces nothing.
      s.projection.mark([FERRY])
      await s.projection.flush()
      expect(s.ran).toEqual(['turn', 'no window', 'announce', 'turn', 'no window'])
    })
  })

  it('leaves the triggers silent for its own writes, which record another path’s', async () => {
    await run(async (s) => {
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.touched.drain()).toEqual([])
      expect(s.heard.count).toBe(0)
      // Another path writes a shared row's text, and a row of the member's own.
      updateBlock(s.ctx, PACK, 'Pack the maps tonight', null, { labels: 'keep' })
      updateBlock(s.ctx, NOTES, 'Notes for the trip', null, { labels: 'keep' })
      expect(s.heard.count).toBe(1)
      expect(s.touched.drain()).toEqual([PACK])
      expect(s.touched.drain()).toEqual([])
    })
  })

  it('records the text written at each row’s write, and a hash of it', async () => {
    await run(async (s) => {
      // The build recorded each row as the index held it.
      const built = s.document.written(FERRY)
      expect(built?.text).toBe('Book the ferry')
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      const written = s.document.written(FERRY)
      expect(written?.text).toBe('Book the ferry at dawn')
      expect(written?.hash).not.toBe(built?.hash)
      // A row the pass didn't touch keeps its last write.
      expect(s.document.written(MAPS)).toEqual({ hash: s.document.written(MAPS)?.hash, text: 'The harbour map' })
    })
  })

  it('writes a mention with the label this index gives its node', async () => {
    await run(async (s) => {
      s.other.setTextFrom(FERRY, `Book the ferry, see [[id:${NOTES}][an old name]]`, null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(labelsOf(s.ctx.db)(NOTES)).toBe('Notes')
      // A day reads as itself where the Calendar hasn't made it, and a node of someone else's as a private one.
      expect(labelsOf(s.ctx.db)('00000000-0000-0000-0003-000020270115')).toBe('Friday, 15 January')
      expect(labelsOf(s.ctx.db)('019b5a10-0000-7000-8000-00000000fffe')).toBe(PRIVATE_NODE_LABEL)
      expect(s.text(FERRY)).toBe(`Book the ferry, see [[id:${NOTES}][Notes]]`)
    })
  })

  it('writes no row the index doesn’t hold as the node’s', async () => {
    await run(async (s) => {
      s.projection.mark([NOTES, '019b5a10-0000-7000-8000-00000000ffff'])
      await s.projection.flush()
      expect(s.text(NOTES)).toBe('Notes')
      expect(s.document.written(NOTES)).toBeNull()
    })
  })
})

describe('an edit another path made (D42)', () => {
  it('is merged at the point of the row’s last write, keeping the words another member added since', async () => {
    await run(async (s) => {
      // Another member's words reach the document, and the index hasn't taken them yet.
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      // Meanwhile another path writes the row from the text the index held.
      updateBlock(s.ctx, FERRY, 'Reserve the ferry', null, { labels: 'keep' })
      await s.projection.reconcile(s.touched.drain())
      expect(s.document.rowContent(FERRY, labelsOf(s.ctx.db))).toBe('Reserve the ferry at dawn')
      // The merge is this computer's own operations, handed on to be sent and shown.
      expect(s.merged).toHaveLength(1)
      expect(s.merged[0]?.peers).toHaveLength(1)
      s.other.take(s.merged[0]?.update ?? new Uint8Array())
      expect(s.other.rowContent(FERRY, labelsOf(s.ctx.db))).toBe('Reserve the ferry at dawn')
      // The index then takes the merged text, and that write is recorded.
      await s.projection.flush()
      expect(s.text(FERRY)).toBe('Reserve the ferry at dawn')
      expect(s.document.written(FERRY)?.text).toBe('Reserve the ferry at dawn')
      expect(s.touched.drain()).toEqual([])
    })
  })

  it('made while Aleph was closed is found at the start by its text, and merged the same way', async () => {
    await run(async (s) => {
      // The document moved on while the app was closed, and the file was edited: the index holds the edit.
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.takeOther()
      s.touched.passing(() => asSharing(s.ctx.db, () => updateBlock(s.ctx, PACK, 'Pack every map', null, { labels: 'keep' })))
      s.other.setTextFrom(MAPS, 'The old harbour map', null)
      s.takeOther()
      await s.projection.reconcile(null)
      await s.projection.flush()
      // The edited row holds both changes; the row nobody edited here takes the document's text.
      expect(s.text(PACK)).toBe('Pack every map and the tent')
      expect(s.text(MAPS)).toBe('The old harbour map')
      expect(s.text(FERRY)).toBe('Book the ferry')
      expect(s.merged).toHaveLength(1)
    })
  })

  // docs/plans/shared-node.md, step 6: a merge forked the whole document, 240 to 740 ms at 10,000 rows (`row-merge.test.ts`).
  it('is written where the document stands, with no merge, when the row is as the index was given it', async () => {
    await run(async (s) => {
      // Another member's words in another row moved the document past the point this row was written at.
      s.other.setTextFrom(MAPS, 'The old harbour map', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      const merges = vi.spyOn(s.document, 'setTextFrom')
      updateBlock(s.ctx, FERRY, 'Reserve the ferry', null, { labels: 'keep' })
      await s.projection.reconcile(s.touched.drain())
      expect(merges.mock.calls).toEqual([[FERRY, 'Reserve the ferry', null]])
      expect(s.document.rowContent(FERRY, labelsOf(s.ctx.db))).toBe('Reserve the ferry')
      expect(s.document.rowContent(MAPS, labelsOf(s.ctx.db))).toBe('The old harbour map')
      // A row a member changed since its write is merged at that write, as before.
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.projection.mark(s.takeOther())
      updateBlock(s.ctx, PACK, 'Pack every map', null, { labels: 'keep' })
      await s.projection.reconcile(s.touched.drain())
      expect(merges.mock.calls.at(-1)?.[2]).not.toBeNull()
      expect(s.document.rowContent(PACK, labelsOf(s.ctx.db))).toBe('Pack every map and the tent')
    })
  })

  it('that changed nothing makes no operation', async () => {
    await run(async (s) => {
      await s.projection.reconcile([FERRY])
      expect(s.merged).toEqual([])
      await s.projection.flush()
      expect(s.text(FERRY)).toBe('Book the ferry')
    })
  })
})

// docs/plans/shared-node.md, step 6: a start wrote every row again, 720 ms at 10,000 rows.
describe('the point of the last pass that left no row waiting', () => {
  /** Whether the document changed no row's text since the point kept beside it, up to which the index was given every text. */
  const settled = (s: Setup): boolean => {
    const kept = s.document.meta('settled')
    return kept !== null && s.document.changedSince(JSON.parse(kept) as ReturnType<SharedDocument['point']>)?.length === 0
  }

  it('lets a start read the index alone: no text of the document, and an edit made while closed still merged', async () => {
    await run(async (s) => {
      // The build kept the point: the index held every text the document was built from.
      expect(settled(s)).toBe(true)
      const reads = vi.spyOn(s.document, 'rowContent')
      const before = s.document.version()
      await s.projection.reconcile(null)
      expect(reads).not.toHaveBeenCalled()
      expect(s.merged).toEqual([])
      expect(s.projection.waiting).toBe(false)
      expect(s.document.gainedSince(before)).toBe(false)
      expect(settled(s)).toBe(true)
      // The file was edited while Aleph was closed: the one row whose text is not the one last written is read and merged.
      s.touched.passing(() => asSharing(s.ctx.db, () => updateBlock(s.ctx, PACK, 'Pack every map', null, { labels: 'keep' })))
      await s.projection.reconcile(null)
      expect(new Set(reads.mock.calls.map(([id]) => id))).toEqual(new Set([PACK]))
      expect(s.merged).toHaveLength(1)
      expect(s.document.rowContent(PACK, labelsOf(s.ctx.db))).toBe('Pack every map')
      await s.projection.flush()
      expect(s.text(PACK)).toBe('Pack every map')
      expect(settled(s)).toBe(true)
    })
  })

  it('is behind a document that took words no pass wrote, and the start then reads the document for those rows alone', async () => {
    await run(async (s) => {
      // A record was saved and the app stopped before its pass. A member's card came too, which is no row's text.
      s.other.setTextFrom(MAPS, 'The old harbour map', null)
      s.takeOther()
      expect(settled(s)).toBe(false)
      const reads = vi.spyOn(s.document, 'rowContent')
      await s.projection.reconcile(null)
      expect(reads.mock.calls.map(([id]) => id)).toEqual([MAPS])
      vi.restoreAllMocks()
      expect(s.projection.waiting).toBe(true)
      expect(settled(s)).toBe(false)
      await s.projection.flush()
      expect(s.text(MAPS)).toBe('The old harbour map')
      // The pass left no row waiting, in a run whose check is done.
      expect(settled(s)).toBe(true)
      expect(s.merged).toEqual([])
    })
  })

  it('lost, or of another document, leaves the start to compare every row', async () => {
    await run(async (s) => {
      s.other.setTextFrom(MAPS, 'The old harbour map', null)
      s.takeOther()
      for (const kept of [null, JSON.stringify([{ peer: '99', counter: 4 }])]) {
        s.document.setMeta('settled', kept)
        const reads = vi.spyOn(s.document, 'rowContent')
        await s.projection.reconcile(null)
        expect(new Set(reads.mock.calls.map(([id]) => id)).size).toBeGreaterThan(3)
        vi.restoreAllMocks()
        expect(s.projection.waiting).toBe(true)
      }
      await s.projection.flush()
      expect(s.text(MAPS)).toBe('The old harbour map')
      expect(settled(s)).toBe(true)
    })
  })

  it('is not kept by a pass before the run’s check, and moves with each pass after it', async () => {
    await run(async (s) => {
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.text(FERRY)).toBe('Book the ferry at dawn')
      // The rows were not checked yet in this run: an edit made while closed may still wait in the index.
      expect(settled(s)).toBe(false)
      await s.projection.reconcile(null)
      expect(settled(s)).toBe(true)
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.projection.mark(s.takeOther())
      expect(settled(s)).toBe(false)
      await s.projection.flush()
      expect(settled(s)).toBe(true)
    })
  })

  it('is kept at once for rows made a moment ago, which wait for no check', async () => {
    await run(async (s) => {
      s.projection.trust()
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.text(PACK)).toBe('Pack the maps and the tent')
      expect(settled(s)).toBe(true)
    })
  })

  it('is forgotten when a row’s write is refused: the other rows are written, the pass is noted, and the next start compares every row', async () => {
    await run(async (s) => {
      await s.projection.reconcile(null)
      s.ctx.db.exec(`CREATE TEMP TRIGGER refuse_one BEFORE UPDATE OF content ON blocks WHEN NEW.id = '${PACK}' BEGIN SELECT RAISE(ABORT, 'refused'); END`)
      s.other.setTextFrom(PACK, 'Pack the maps and the tent', null)
      s.other.setTextFrom(FERRY, 'Book the ferry at dawn', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.text(FERRY)).toBe('Book the ferry at dawn')
      expect(s.text(PACK)).toBe('Pack the maps')
      expect(s.ran).toContain('failed')
      expect(s.document.meta('settled')).toBeNull()
      expect(s.projection.waiting).toBe(false)
      // The next start's check finds the row, and writes it once nothing refuses it.
      s.ctx.db.exec('DROP TRIGGER temp.refuse_one')
      await s.projection.reconcile(null)
      await s.projection.flush()
      expect(s.text(PACK)).toBe('Pack the maps and the tent')
      expect(settled(s)).toBe(true)
    })
  })
})

describe('a pass of many rows', () => {
  it('writes for 20 ms, leaves the rest to the next turn of the write line, and tells the windows once', async () => {
    await run(async (s) => {
      s.projection.trust()
      for (const [id, text] of [
        [FERRY, 'Book the ferry at dawn'],
        [PACK, 'Pack the maps and the tent'],
        [MAPS, 'The old harbour map'],
      ] as const)
        s.other.setTextFrom(id, text, null)
      s.projection.mark(s.takeOther())
      // A clock on which every row takes longer than a pass has.
      let now = 0
      vi.spyOn(performance, 'now').mockImplementation(() => (now += 25))
      const kept = s.document.meta('settled')
      const turns: Array<string | null> = []
      const turn = s.ctx.line?.turn.bind(s.ctx.line)
      if (s.ctx.line === undefined || turn === undefined) throw new Error('the test has no write line')
      s.ctx.line.turn = (go) => {
        // What the point was before each pass: only the last one moves it.
        turns.push(s.document.meta('settled'))
        return turn(go)
      }
      await s.projection.flush()
      vi.restoreAllMocks()
      expect(turns).toEqual([kept, kept, kept])
      expect(s.ran.filter((what) => what === 'announce')).toHaveLength(1)
      expect([s.text(FERRY), s.text(PACK), s.text(MAPS)]).toEqual(['Book the ferry at dawn', 'Pack the maps and the tent', 'The old harbour map'])
      expect(s.document.meta('settled')).toBe(JSON.stringify(s.document.point()))
    })
  })
})

describe('the person’s own labels of a row a member renames as they type (#2421)', () => {
  const link = (label: string) => `[[id:${TRIP}][${label}]]`
  /** The other member's row reads `words`, and a pass writes it. */
  const typed = async (s: Setup, words: string): Promise<void> => {
    s.other.setTextFrom(TRIP, words, null)
    s.projection.mark(s.takeOther())
    await s.projection.flush()
  }
  const rests = (s: Setup) => s.waits.filter((wait) => wait.ms === LABELS_REST_MS)
  /** The one rest that runs, fired, and its settle let finish. */
  const rested = async (s: Setup): Promise<void> => {
    const live = rests(s).filter((wait) => !wait.cancelled)
    expect(live).toHaveLength(1)
    live[0]?.then()
    await new Promise((done) => setImmediate(done))
  }

  it('follow its name once its text rests, from the name before the typing, in the write line’s turn and as no window', async () => {
    await run(async (s) => {
      updateBlock(s.ctx, NOTES, `Notes ${link('Trip plan')}`, null)
      await typed(s, 'Trip plan, M')
      await typed(s, 'Trip plan, Ma')
      // Each pass wrote the row, and left her link as it was.
      expect(s.text(TRIP)).toBe('Trip plan, Ma')
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan')}`)
      // Each pass starts the row's rest over, and so does a change to it before the next pass.
      s.other.setTextFrom(TRIP, 'Trip plan, May', null)
      s.projection.mark(s.takeOther())
      expect(rests(s).map((wait) => wait.cancelled)).toEqual([true, true, true, false])
      await s.projection.flush()
      expect(LABELS_REST_MS).toBe(2000)
      s.ran.length = 0
      await rested(s)
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan, May')}`)
      expect(s.ran).toEqual(['turn', 'no window', 'announce'])
      // Nothing waits any more.
      await typed(s, 'Trip plan, May')
      expect(rests(s).filter((wait) => !wait.cancelled)).toHaveLength(1)
    })
  })

  it('follow at once from the text another path writes before the rest, the mention in a row of the node with them', async () => {
    await run(async (s) => {
      updateBlock(s.ctx, NOTES, `Notes ${link('Trip plan')}`, null)
      const ferry = `Book the ferry for ${link('Trip plan')}`
      asSharing(s.ctx.db, () => updateBlock(s.ctx, FERRY, ferry, null, { labels: 'keep' }))
      await typed(s, 'Trip plan, M')
      // The person writes the row's text herself, by another path, before it rests.
      updateBlock(s.ctx, TRIP, 'Trip plan, May', null)
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan, May')}`)
      // The row of the node names it by the name before the typing, and follows to the name she wrote: the document
      // holds its mention as the node's id alone, labelled on each computer (#2420).
      expect(s.text(FERRY)).toBe(`Book the ferry for ${link('Trip plan, May')}`)
      // The rest then finds nothing waiting, and tells the windows nothing.
      s.ran.length = 0
      await rested(s)
      expect(s.ran).toEqual(['turn', 'no window'])
    })
  })

  it('follow when the projection stops, before the row rests', async () => {
    await run(async (s) => {
      updateBlock(s.ctx, NOTES, `Notes ${link('Trip plan')}`, null)
      await typed(s, 'Trip plan, May')
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan')}`)
      await s.projection.stop()
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan, May')}`)
      expect(rests(s).map((wait) => wait.cancelled)).toEqual([true])
    })
  })

  const waiting = (db: Database) => db.prepare('SELECT id, from_text, scope, up_to FROM labels_waiting').all()

  it('keep their wait in the index with the row’s text, and follow at the next start when a crash cut it short (#2427)', async () => {
    await run(async (s) => {
      updateBlock(s.ctx, NOTES, `Notes ${link('Trip plan')}`, null)
      await typed(s, 'Trip plan, M')
      await typed(s, 'Trip plan, May')
      expect(waiting(s.ctx.db)).toEqual([{ id: TRIP, from_text: 'Trip plan', scope: 'own', up_to: 'Trip plan, May' }])
      // A crash: the process ends before the rest, and the next one opens the index again.
      const db = openDatabase(dirname(s.ctx.db.name))
      try {
        // Its first read sees the wait, so every reader takes her label as following.
        expect(deferredLabelsFrom(db, TRIP)).toBe('Trip plan')
        expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan')}`)
        // The next start's check settles it, once, as no window, and the wait is cleared with it.
        const next = s.again(db)
        s.ran.length = 0
        await next.reconcile(null)
        expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTES)).toBe(`Notes ${link('Trip plan, May')}`)
        expect(s.ran).toEqual(['turn', 'no window', 'announce'])
        expect(waiting(db)).toEqual([])
        // A start after that finds nothing waiting.
        s.ran.length = 0
        await s.again(db).reconcile(null)
        expect(s.ran).toEqual([])
      } finally {
        db.close()
      }
    })
  })

  it('land with the row’s text or not at all (#2427)', async () => {
    await run(async (s) => {
      updateBlock(s.ctx, NOTES, `Notes ${link('Trip plan')}`, null)
      // The wait's write refused: the row's write goes back with it, and the pass is noted.
      s.ctx.db.exec("CREATE TEMP TRIGGER refuse_wait BEFORE INSERT ON labels_waiting BEGIN SELECT RAISE(ABORT, 'refused'); END")
      s.other.setTextFrom(TRIP, 'Trip plan, May', null)
      s.projection.mark(s.takeOther())
      await s.projection.flush()
      expect(s.ran).toContain('failed')
      expect(s.text(TRIP)).toBe('Trip plan')
      expect(waiting(s.ctx.db)).toEqual([])
      expect(deferredLabelsFrom(s.ctx.db, TRIP)).toBeUndefined()
      // Let through, the next pass writes both, and the labels follow once the row rests.
      s.ctx.db.exec('DROP TRIGGER refuse_wait')
      s.projection.mark([TRIP])
      await s.projection.flush()
      expect(s.text(TRIP)).toBe('Trip plan, May')
      expect(waiting(s.ctx.db)).toHaveLength(1)
      await rested(s)
      expect(s.text(NOTES)).toBe(`Notes ${link('Trip plan, May')}`)
      expect(waiting(s.ctx.db)).toEqual([])
    })
  })
})
