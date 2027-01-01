// A large node's checkpoint cut away from the main process
// (docs/plans/shared-node.md, D28 and step 6): the job's snapshot is the
// document at the point it was asked for, whatever was saved since, and the
// keeper hands it over with what it covers until it is let go.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { heldJobs } from '../../../test-support/share-jobs.js'
import { loro } from '../document/loro.js'
import { CheckpointAway } from './checkpoint-away.js'
import { CHECKPOINT_FILE, runCheckpointJob } from './checkpoint-job.js'
import { documentPath } from './node-store.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const NODE = '019b5a10-0000-7000-8000-00000000c010'
const ROW = '019b5a10-0000-7000-8000-00000000c011'
const CREATED = Date.parse('2026-09-30T12:00:00Z')
const COVERED = { covers: 12, mark: null, since: { records: 5000, bytes: 64_000 } }
const roots: string[] = []
const open: SharedDocument[] = []

afterEach(() => {
  for (const document of open.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** A node's folder in app data, its document a plan of two rows, saved. */
function nodeFolder(): { dir: string; document: SharedDocument } {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-checkpoint-away-'))
  roots.push(dir)
  const document = openSharedDocument(documentPath(dir), 7n)
  open.push(document)
  const card = testActor(ana, anaDesktop, 'Ana Lima').card()
  if (card === null) throw new Error('the test actor has no card')
  document.seed(
    [
      { id: NODE, created: CREATED, updated: CREATED, kind: null, content: 'Trip plan', children: [{ b: ROW }] },
      { id: ROW, created: CREATED, updated: CREATED, kind: null, content: 'Book the ferry', children: [] },
    ],
    card,
  )
  document.save()
  return { dir, document }
}

const file = (dir: string): string => join(dir, CHECKPOINT_FILE)
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
/** A snapshot's whole content, for a comparison. */
const read = (snapshot: Uint8Array): unknown => {
  const doc = loro.LoroDoc.fromSnapshot(snapshot)
  try {
    return { held: doc.toJSON() as unknown, at: doc.frontiers() }
  } finally {
    doc.free()
  }
}

describe('a checkpoint’s job', () => {
  it('cuts the document as it stood at the point asked for, whatever the store took since', () => {
    const { dir, document } = nodeFolder()
    const at = document.point()
    const then = read(document.snapshot())
    // The node went on while the job waited for its process: the store holds more than the snapshot may.
    document.setTextFrom(ROW, 'Book the ferry at dawn', null)
    document.save()
    const cut = runCheckpointJob({ kind: 'checkpoint', dir, at })
    const snapshot = new Uint8Array(readFileSync(file(dir)))
    expect(cut.bytes).toBe(snapshot.length)
    expect(read(snapshot)).toEqual(then)
    expect(existsSync(`${file(dir)}.writing`)).toBe(false)
    // Asked for where the store stands, it is the document's own snapshot.
    runCheckpointJob({ kind: 'checkpoint', dir, at: document.point() })
    expect(read(new Uint8Array(readFileSync(file(dir))))).toEqual(read(document.snapshot()))
  })
})

describe('a checkpoint kept until it is sent', () => {
  it('is none until the job answers, then the snapshot with what it covers, and is gone once let go', async () => {
    const { dir, document } = nodeFolder()
    const away = new CheckpointAway(dir)
    const held = heldJobs()
    const heard: boolean[] = []
    expect(away.making).toBe(false)
    away.begin(held.jobs, document.point(), COVERED, (cut) => heard.push(cut))
    expect(await held.asked).toEqual({ kind: 'checkpoint', dir, at: document.point() })
    expect(away.making).toBe(true)
    expect(away.take()).toBeNull()
    held.answer(held.build())
    await turn()
    expect(heard).toEqual([true])
    expect(away.making).toBe(false)
    const taken = away.take()
    expect(taken).toMatchObject(COVERED)
    expect(read(taken?.snapshot ?? new Uint8Array())).toEqual(read(document.snapshot()))
    // Taken again until it is sent: a pass the relay did not answer sends the same.
    expect(away.take()).not.toBeNull()
    away.drop()
    expect(away.take()).toBeNull()
    expect(existsSync(file(dir))).toBe(false)
  })

  it('let go while the job runs, it stops the job, hears nothing of it and leaves no file', async () => {
    const { dir, document } = nodeFolder()
    const away = new CheckpointAway(dir)
    const held = heldJobs()
    const heard: boolean[] = []
    away.begin(held.jobs, document.point(), COVERED, (cut) => heard.push(cut))
    await held.asked
    // The job had written its file when the node stopped.
    held.build()
    expect(existsSync(file(dir))).toBe(true)
    away.drop()
    expect(held.stopped()).toBe(true)
    await turn()
    expect(heard).toEqual([])
    expect(away.making).toBe(false)
    expect(away.take()).toBeNull()
    expect(existsSync(file(dir))).toBe(false)
  })

  it('a job that fails is told, and leaves no checkpoint', async () => {
    const { dir, document } = nodeFolder()
    const away = new CheckpointAway(dir)
    const held = heldJobs()
    const heard: boolean[] = []
    away.begin(held.jobs, document.point(), COVERED, (cut) => heard.push(cut))
    await held.asked
    held.answer({ ok: false, error: 'the job’s process stopped (1)' })
    await turn()
    expect(heard).toEqual([false])
    expect(away.making).toBe(false)
    expect(away.take()).toBeNull()
  })

  it('removes at a start the file a stop left, which nothing says the cover of', () => {
    const { dir } = nodeFolder()
    writeFileSync(file(dir), new Uint8Array([1, 2, 3]))
    writeFileSync(`${file(dir)}.writing`, new Uint8Array([1]))
    const away = new CheckpointAway(dir)
    expect(existsSync(file(dir))).toBe(false)
    expect(existsSync(`${file(dir)}.writing`)).toBe(false)
    expect(away.take()).toBeNull()
  })
})
