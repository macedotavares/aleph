// The save thread (EA15b part 2d, docs/plans/ea15-the-budgets.md, decision
// 9): a large save's bytes and blob ids made off the main process. What it
// makes is what the main process makes, byte for byte; a flight lands the
// same save with it and without it; and a thread that fails, can't start, or
// answers after a settle leaves the save to the main process, landed once.

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { EncodedText, blobId } from './org-file-state.js'
import { SaveFlight, onThread, type FlightSteps, type Landing } from './save-flight.js'
import { startSaveBytes, type MadeBytes, type SaveBytes } from './save-bytes.js'
import { PART_CHUNK, TextParts } from './org-sync/text-parts.js'
import { present } from '@aleph/shared'

const TEXTS: Array<[string, string]> = [
  ['home.org', '* Home\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000008\n:END:\n'],
  ['library/2026-10.org', '* Ação, coração, Phase 1 — Local\n'],
  ['calendar/2026-11.org', '* A day 🗓️ with 👩🏽‍💻 in it\n'],
  ['library/2026-09.org', '* A long month, à beira-mar\n'.repeat(Math.ceil((3 << 20) / 28))],
]

let root: string
let thread: SaveBytes | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-save-bytes-'))
})

afterEach(() => {
  thread?.stop()
  thread = null
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** The thread's TypeScript runs through tsx, by a shim that registers it. */
function start(): SaveBytes {
  process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, 'save-bytes-worker.ts')
  thread = startSaveBytes(resolve(import.meta.dirname, '../../test-support/tsx-worker.mjs'))
  return thread
}

type Encode = NonNullable<FlightSteps['encode']>

/** A flight of `TEXTS`, every one of them a change the save writes: what landed, each time it did. */
function flight(label: string, encode?: Encode) {
  const texts = new Map(TEXTS.map(([path, text]) => [path, new EncodedText(text)]))
  const landings: Landing[] = []
  let failed: unknown = null
  const made = new SaveFlight(texts, join(root, 'staging'), label, {
    changes: () => new Map(texts),
    writes: () => true,
    land: landing => void landings.push(landing),
    failed: err => void (failed = err),
    ...(encode === undefined ? {} : { encode }),
  })
  return { texts, landings, made, failed: () => failed }
}

/** What a landing holds: each path's blob, and the bytes staged for its file and for its copy. */
const held = (landing: Landing) =>
  [...landing.changes.keys()].map(path => ({
    path,
    blob: landing.blobs.get(path),
    file: readFileSync(present(present(landing.staged).files.get(path))).toString('utf8'),
    copy: readFileSync(present(present(landing.staged).copies.get(path))).toString('utf8'),
  }))
const expected = TEXTS.map(([path, text]) => ({ path, blob: blobId(text), file: text, copy: text }))
const landed = (of: { landings: Landing[] }) => vi.waitFor(() => { expect(of.landings.length).toBeGreaterThan(0) }, { interval: 5, timeout: 10_000 })

describe('the save thread', () => {
  it('makes the bytes and the blob id the main process makes', async () => {
    const made = await start().encode(TEXTS)
    expect([...made.keys()]).toEqual(TEXTS.map(([path]) => path))
    for (const [path, text] of TEXTS) {
      const here = new EncodedText(text)
      const there = present(made.get(path))
      expect(there.size).toBe(here.bytes.length)
      expect(there.framed.subarray(there.framed.length - there.size).equals(here.bytes)).toBe(true)
      expect(there.framed.subarray(0, there.framed.length - there.size).toString('latin1')).toBe(`blob ${there.size}\0`)
      expect(there.blob).toBe(blobId(text))
      expect(there.blob).toBe(here.blobNow())
    }
  })

  it('a text takes the first bytes it is given, and keeps the ones it made', async () => {
    const [path, text] = present(TEXTS[1])
    const there = present((await start().encode([[path, text]])).get(path))
    const taken = new EncodedText(text)
    expect(taken.made).toBe(false)
    taken.took(there.framed, there.blob, there.size)
    expect(taken.made).toBe(true)
    expect(taken.bytes.buffer).toBe(there.framed.buffer)
    expect(taken.bytes.toString('utf8')).toBe(text)
    expect(taken.blobNow()).toBe(blobId(text))
    // Made here first: the thread's, arriving after, are left.
    const here = new EncodedText(text)
    const own = here.bytes
    here.took(there.framed, there.blob, there.size)
    expect(here.bytes.buffer).toBe(own.buffer)
    expect(await here.blob()).toBe(blobId(text))
  })

  it('a flight with the thread lands the changes and blobs one without it lands', async () => {
    const without = flight('a')
    without.made.fly()
    await landed(without)

    const bytes = start()
    const asked: string[][] = []
    const through = flight('b', async texts => {
      asked.push(texts.map(([path]) => path))
      return bytes.encode(texts)
    })
    through.made.fly()
    await landed(through)

    expect(held(present(without.landings[0]))).toEqual(expected)
    expect(held(present(through.landings[0]))).toEqual(expected)
    expect(asked).toEqual([TEXTS.map(([path]) => path)])
    await new Promise(r => setTimeout(r, 50))
    expect(without.landings).toHaveLength(1)
    expect(through.landings).toHaveLength(1)
    expect(through.failed()).toBeNull()
  })

  it('a flight whose thread rejects lands them too, its bytes made here', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = flight('c', () => Promise.reject(new Error('no thread')))
    f.made.fly()
    await landed(f)
    expect(held(present(f.landings[0]))).toEqual(expected)
    expect(f.failed()).toBeNull()
    expect(errors.mock.calls.map(call => String(call[0]))).toEqual(['[org] the save thread failed; its bytes are made here:'])
  })

  it('a flight whose thread cannot start lands them too', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    thread = startSaveBytes(join(root, 'no-such-worker.js'))
    const bytes = thread
    const f = flight('d', texts => bytes.encode(texts))
    f.made.fly()
    await landed(f)
    expect(held(present(f.landings[0]))).toEqual(expected)
    expect(f.failed()).toBeNull()
    expect(errors.mock.calls.map(call => String(call[0]))).toEqual(['[org] the save thread failed; its bytes are made here:'])
  })

  it('a flight finished while its thread is pending lands once', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bytes = start()
    let answer: (made: Map<string, MadeBytes>) => void = () => {}
    let asked = false
    const f = flight('e', () => {
      asked = true
      return new Promise<Map<string, MadeBytes>>(r => void (answer = r))
    })
    f.made.fly()
    await vi.waitFor(() => { expect(asked).toBe(true) })
    expect(f.landings).toHaveLength(0)
    // A settle: every text's bytes made here.
    f.made.finish()
    expect(f.landings).toHaveLength(1)
    expect(held(present(f.landings[0]))).toEqual(expected)
    const own = new Map([...f.texts].map(([path, text]) => [path, text.bytes.buffer]))
    // The thread answers after: nothing lands again, and the texts keep their bytes.
    answer(await bytes.encode(TEXTS))
    await new Promise(r => setTimeout(r, 50))
    expect(f.landings).toHaveLength(1)
    for (const [path, text] of f.texts) expect(text.bytes.buffer).toBe(own.get(path))
    expect(f.failed()).toBeNull()

    // And one whose thread rejects after the settle says nothing of it.
    let reject: (err: Error) => void = () => {}
    const g = flight('f', () => new Promise<Map<string, MadeBytes>>((_, no) => void (reject = no)))
    g.made.fly()
    await new Promise(r => setTimeout(r, 10))
    g.made.finish()
    reject(new Error('the session closed'))
    await new Promise(r => setTimeout(r, 50))
    expect(g.landings).toHaveLength(1)
    expect(errors).not.toHaveBeenCalled()
  })

  it("checkpoints an index's WAL on a connection of its own, the main one open (EA15b part 16)", async () => {
    const db = new Database(join(root, 'index.db'))
    try {
      db.pragma('journal_mode = WAL')
      db.pragma('wal_autocheckpoint = 0')
      db.exec('CREATE TABLE t (x)')
      const insert = db.prepare('INSERT INTO t VALUES (?)')
      db.transaction(() => {
        for (let i = 0; i < 2_000; i++) insert.run('x'.repeat(200))
      })()
      const done = await start().checkpoint(join(root, 'index.db'))
      expect(done.log).toBeGreaterThan(0)
      expect(done.copied).toBe(done.log)
      expect(db.prepare('SELECT COUNT(*) FROM t').pluck().get()).toBe(2_000)
    } finally {
      db.close()
    }
  })

  it('answers that wait on a stopped thread reject', async () => {
    const bytes = start()
    const waiting = bytes.encode(TEXTS)
    bytes.stop()
    await expect(waiting).rejects.toThrow('the session closed')
    // And the next ask starts it again.
    expect(present((await bytes.encode([present(TEXTS[0])])).get('home.org')).blob).toBe(blobId(present(TEXTS[0])[1]))
  })

  // macedotavares/aleph-backlog#1304: a month of 164 M characters reached the
  // thread as one message, and the thread's copy of it ran the heap cage out.
  describe('a text held as parts (E107, #1304)', () => {
    /**
     * A month as the writer gives it: slices of its text and pages between
     * them, three chunks and more long, a four-byte character astride the
     * chunk's edge and two-byte ones throughout.
     */
    const MONTH = 'library/2026-10.org'
    const HOME = '* Home\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000008\n:END:\n'
    const month = () => {
      const page = '** Página, coração\n'.repeat(4_000)
      const head = 'x'.repeat(PART_CHUNK - 1) + '🗓️ à beira-mar\n'
      const tail = '* Ação\n'.repeat(Math.ceil((2 * PART_CHUNK) / 7))
      return new TextParts([head, page, tail.slice(0, PART_CHUNK + 3), page, tail.slice(PART_CHUNK + 3)])
    }

    /** A flight of the month as parts beside a whole text, through `bytes`. */
    function partsFlight(label: string, bytes: SaveBytes | null) {
      const parts = month()
      const texts = new Map<string, EncodedText | TextParts>([
        [MONTH, parts],
        ['home.org', new EncodedText(HOME)],
      ])
      const landings: Landing[] = []
      const made = new SaveFlight(texts, join(root, 'staging'), label, {
        changes: () => new Map(texts),
        writes: () => true,
        land: landing => {
          landings.push(landing)
        },
        failed: () => {},
        ...(bytes === null ? {} : onThread(() => bytes)),
      })
      return { parts, landings, made }
    }

    /** What the first landing staged for the month, its file and its copy, and its blob. */
    const monthLanded = (landings: readonly Landing[]) => {
      const landing = landings[0]
      const file = landing?.staged?.files.get(MONTH)
      const copy = landing?.staged?.copies.get(MONTH)
      return {
        file: file === undefined ? null : readFileSync(file).toString('utf8'),
        copy: copy === undefined ? null : readFileSync(copy).toString('utf8'),
        blob: landing?.blobs.get(MONTH),
        home: landing?.blobs.get('home.org'),
        staged: [...(landing?.staged?.files.values() ?? []), ...(landing?.staged?.copies.values() ?? [])].map(f => f.slice(join(root, 'staging').length + 1)).sort(),
      }
    }

    it('reaches the thread a chunk at a time, and lands the bytes and blob of the text joined', async () => {
      const sent = vi.spyOn(Worker.prototype, 'postMessage')
      const f = partsFlight('p', start())
      f.made.fly()
      await landed(f)
      const joined = String(f.parts)
      const out = monthLanded(f.landings)
      expect({ ...out, staged: null }).toEqual({ file: joined, copy: joined, blob: blobId(joined), home: blobId(HOME), staged: null })
      // No message to the thread holds more than a chunk of the month, and none holds it whole.
      const messages = sent.mock.calls.map(([message]) => message as { chunk?: unknown; texts?: Array<[string, string]> })
      expect(messages.flatMap(m => (m.texts ?? []).map(([path]) => path))).toEqual(['home.org'])
      const chunks = messages.flatMap(m => (typeof m.chunk === 'string' ? [m.chunk.length] : []))
      expect(Math.max(...chunks)).toBeLessThanOrEqual(PART_CHUNK)
      expect(chunks.reduce((a, b) => a + b, 0)).toBe(joined.length)
      expect(chunks.length).toBeGreaterThanOrEqual(Math.ceil(joined.length / PART_CHUNK))
      // What it staged beside the landing's own files: nothing.
      expect(readdirSync(join(root, 'staging')).sort()).toEqual(out.staged)
    })

    it('written here when the thread fails, and here alone when the flight is finished meanwhile', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      thread = startSaveBytes(join(root, 'no-such-worker.js'))
      const f = partsFlight('q', thread)
      f.made.fly()
      await landed(f)
      const joined = String(f.parts)
      expect({ ...monthLanded(f.landings), staged: null }).toEqual({ file: joined, copy: joined, blob: blobId(joined), home: blobId(HOME), staged: null })
      expect(errors.mock.calls.map(call => String(call[0]))[0]).toBe('[org] the save thread failed; its text is written here:')

      // A settle while the thread writes: the flight lands once, from parts written here, and the thread's files go.
      thread.stop()
      const g = partsFlight('r', start())
      g.made.fly()
      await new Promise(r => setTimeout(r, 5))
      g.made.finish()
      expect(g.landings).toHaveLength(1)
      expect(monthLanded(g.landings).file).toBe(joined)
      await vi.waitFor(
        () => {
          expect(readdirSync(join(root, 'staging')).filter(name => name.startsWith('rp-'))).toEqual([])
        },
        { interval: 10, timeout: 10_000 },
      )
      expect(g.landings).toHaveLength(1)
    })
  })
})
