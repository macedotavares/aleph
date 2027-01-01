// A node of many rows (docs/plans/shared-node.md, step 6: past 500 rows its
// whole-document work leaves the main process's one go). Shared, its build
// and first checkpoint run in the jobs process on the long-write line: built
// in the main process, 5,000 rows held it 1.8 s and 10,000 rows 3.1 to 5.4 s.
// A start checks its rows in slices and writes none again (720 ms at 10,000
// rows before), a later checkpoint is cut in the jobs process, and a join's
// rows are made in slices on the write line (4.7 s in one turn at 5,000).
//
// The tests that measure run each as the app does, with the jobs process a
// child process of the test's (`test-support/share-jobs.ts`) and the relay
// step 4's over a real socket, and measure the longest time this process,
// the main process's stand-in, runs one task. `ALEPH_PERF_SHARE_ROWS` takes
// another count of rows, and `ALEPH_SHARE_MEASURE` names a file the holds
// are written to.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync, cpSync, existsSync, writeFileSync } from 'node:fs'
import { ROOT_BLOCK_ID, HOME_BLOCK_ID, present, type LongWriteProgress } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { onTheMac } from '../../../test-support/on-the-mac.js'
import { childJobs, heldJobs } from '../../../test-support/share-jobs.js'
import { everyTable } from '../../../test-support/twin-writes.js'
import { loro } from '../document/loro.js'
import { renderFolder } from '../org-sync/sync.js'
import { updateBlock } from '../services/block-edits.js'
import { asSharing } from '../services/shared-guard.js'
import { WriteLine } from '../services/write-line.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import { CheckpointAway } from './checkpoint-away.js'
import { documentPath, nodeDir } from './node-store.js'
import { SharedDocument, openSharedDocument } from './shared-document.js'
import { EMPTY_WORKSPACE, documentOf, heading, member, removeRoots, testActor, until, type Member } from './test-support.js'

const ROWS = Number(process.env['ALEPH_PERF_SHARE_ROWS'] ?? 2000)
const MEASURE = process.env['ALEPH_SHARE_MEASURE']

const PLAN = '019b5a10-0000-7000-8000-0000000c0000'
const NOTES = '019b5a10-0000-7000-8000-0000000d0000'
const rowId = (i: number): string => `019b5a10-0000-7000-8000-${String(i).padStart(12, '0')}`
/** A row's text as `planOf` writes it, for a row that heads no section. */
const rowText = (i: number): string => `Row ${String(i)} of the plan, with a *bold* word and as many words as a line of notes holds`

/** A plan of `rows` rows under Home, itself counted: sections of forty rows, each row a line of notes with a bold word, and a row beside the plan. */
function planOf(rows: number): string {
  const parts = [heading(1, 'Root', ROOT_BLOCK_ID), heading(2, 'Home', HOME_BLOCK_ID), heading(3, 'A plan of many rows', PLAN)]
  for (let i = 1; i < rows; i++) {
    parts.push(i % 40 === 1 ? heading(4, `Section ${String(Math.ceil(i / 40))} of the plan`, rowId(i)) : heading(5, rowText(i), rowId(i)))
  }
  parts.push(heading(3, 'Notes', NOTES))
  return parts.join('')
}

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let hosts: WorkspaceJobs[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const one of members) await one.close()
  members = []
  for (const host of hosts) host.stop()
  hosts = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

/** A workspace's write line, with what it told the windows. `sliced` hears of each slice a large write ran, and of each call's writes. */
function lineOf(sliced?: (line: WriteLine) => void): { line: WriteLine; progress: LongWriteProgress[] } {
  const progress: LongWriteProgress[] = []
  const line: WriteLine = new WriteLine(
    {
      ready: () => true,
      begin: () => undefined,
      end: () => undefined,
      changed: () => sliced?.(line),
      progress: (p) => void progress.push(p),
    },
    // A test that acts between two slices has them short enough that the first ends with rows still to make.
    sliced === undefined ? {} : { sliceMs: 1 },
  )
  return { line, progress }
}

const PEOPLE = {
  ana: () => testActor(ana, anaDesktop, 'Ana Lima'),
  bea: () => testActor(bea, beaLaptop, 'Bea Sousa'),
  cai: () => testActor(cai, caiLaptop, 'Cai Reis'),
}

interface Options {
  text: string
  jobs?: WorkspaceJobs
  line?: WriteLine
  who?: 'ana' | 'bea' | 'cai'
  from?: number
  workspace?: Member
}

function computer({ text, jobs, line, who = 'ana', from = 500, workspace }: Options): Member {
  // A computer started again keeps its key store, which a new actor of the tests' would not.
  const actor = workspace?.actor ?? PEOPLE[who]()
  const big = jobs === undefined || line === undefined ? {} : { big: { jobs, line, from } }
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots, ...big, ...(workspace === undefined ? {} : { workspace }) })
  // The computer started again closes the index it took over.
  members = [...members.filter((one) => one !== workspace), made]
  return made
}

/** The longest times this process ran one task, measured between the turns of its event loop, each with when it began. */
function watchHolds(): {
  longest: () => Array<{ ms: number; at: number }>
  mark: (name: string) => void
  marks: Array<{ name: string; at: number }>
  stop: () => void
} {
  const began = performance.now()
  let last = began
  let on = true
  let held: Array<{ ms: number; at: number }> = []
  const marks: Array<{ name: string; at: number }> = []
  /** The task that ends now, counted. */
  const count = (): void => {
    const now = performance.now()
    if (now - last > (held.at(-1)?.ms ?? 0) || held.length < 5) {
      held = [...held, { ms: Math.round(now - last), at: Math.round(last - began) }].sort((a, b) => b.ms - a.ms).slice(0, 5)
    }
    last = now
  }
  const tick = (): void => {
    if (!on) return
    count()
    setImmediate(tick)
  }
  setImmediate(tick)
  return {
    longest: () => held,
    mark: (name) => void marks.push({ name, at: Math.round(performance.now() - began) }),
    marks,
    stop: () => {
      // What ran since the loop last turned counts too: a watch that ends inside its first task still measured it.
      if (on) count()
      on = false
    },
  }
}

/** What the folder's files would hold, and the index's rows that say what is shared. */
const filesOf = (one: Member): Array<[string, string]> => [...renderFolder(one.db).files].sort(([a], [b]) => (a < b ? -1 : 1))
const sharedRows = (one: Member): unknown[] => one.db.prepare('SELECT block_id, node_id FROM shared_blocks ORDER BY block_id').all()
const placesOf = (one: Member): unknown[] => one.db.prepare('SELECT block_id, parent_id, position FROM placements ORDER BY block_id, parent_id, position').all()
const isShared = (one: Member): boolean => one.db.prepare('SELECT 1 FROM shared_blocks WHERE node_id = ?').get(PLAN) !== undefined
/** Every row of the node but the node itself, as a member's index holds it: its text, kind and times, and where it sits. */
const rowsOf = (one: Member): unknown[] =>
  one.db
    .prepare(
      `SELECT b.id, b.content, b.type, b.kind, b.created_at, b.updated_at, p.parent_id, p.position
       FROM shared_blocks s JOIN blocks b ON b.id = s.block_id JOIN placements p ON p.block_id = b.id
       WHERE s.node_id = ? AND b.id <> s.node_id ORDER BY b.id`,
    )
    .all(PLAN)
/** The first checkpoint of a share is written, and nothing waits on the owner's line. */
async function shared(owner: Member): Promise<void> {
  expect(await owner.service.share(PLAN)).toEqual({ ok: true })
  await until('the first checkpoint is written', () => owner.service.peek(PLAN)?.state.seeded === true, 60_000)
  await owner.service.idle()
}
/** `joiner` asks to join with a link of the owner's, and holds the node's rows. */
async function joined(owner: Member, joiner: Member): Promise<void> {
  const invited = await owner.service.invite(PLAN)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await joiner.service.join(invited.link)).toEqual({ ok: true })
  await until('the joiner holds the node', () => joiner.service.peek(PLAN)?.state.stage === 'open', 120_000)
  await joiner.service.idle()
}
/** The longest hold of a watch that ended, written to the measures' file when one is named. */
function longestOf(holds: ReturnType<typeof watchHolds>, what: string): number {
  holds.stop()
  const held = holds.longest()
  if (MEASURE !== undefined)
    appendFileSync(MEASURE, `${JSON.stringify({ rows: ROWS, what, held, marks: holds.marks, rssMb: Math.round(process.memoryUsage().rss / 1e6) })}\n`)
  return present(held[0]).ms
}
/** A snapshot's whole content and the point it stands at, for a comparison. */
function readSnapshot(snapshot: Uint8Array): unknown {
  const doc = loro.LoroDoc.fromSnapshot(snapshot)
  try {
    return { held: doc.toJSON() as unknown, at: doc.frontiers() }
  } finally {
    doc.free()
  }
}
/** What each row's write into the index was recorded as, beside the document. */
const writtenOf = (one: Member): Array<string | null> => {
  const document = present(one.service.peek(PLAN)).document
  return document
    .rows()
    .sort()
    .map((id) => document.written(id)?.hash ?? null)
}

describe('a node of many rows, shared', () => {
  it(`${ROWS.toLocaleString('en')} rows are built in the jobs process, this process held under 250 ms at every step, and end as a share made in one go ends`, async () => {
    const text = planOf(ROWS)
    const { jobs, forked } = childJobs()
    hosts.push(jobs)
    const { line, progress } = lineOf()
    const away = computer({ text, jobs, line })
    // What this process reads out of a document: nothing, while the job's cut is what it sends.
    const cuts = vi.spyOn(SharedDocument.prototype, 'ownSince')
    const snapshots = vi.spyOn(SharedDocument.prototype, 'snapshot')
    const holds = watchHolds()
    expect(await away.service.share(PLAN)).toEqual({ ok: true })
    holds.mark('the share answered')
    await until('the relay holds the room', async () => (await away.service.nodes())[0]?.opened === true, 60_000)
    holds.mark('the room is open')
    await until('the first checkpoint is written', () => away.service.peek(PLAN)?.state.seeded === true, 60_000)
    holds.mark('the first checkpoint is written')
    holds.stop()
    const held = holds.longest()
    if (MEASURE !== undefined) appendFileSync(MEASURE, `${JSON.stringify({ rows: ROWS, held, marks: holds.marks })}\n`)
    expect(present(held[0]).ms).toBeLessThan(onTheMac(250))

    // It went through the jobs process, as one large write the windows heard of: no count while its nodes were read, then theirs.
    expect(forked()).toBe(1)
    expect(new Set(progress.map((p) => p.kind))).toEqual(new Set(['share']))
    expect(new Set(progress.map((p) => p.id)).size).toBe(1)
    expect(progress.at(-1)).toMatchObject({ ended: true, outcome: 'done', total: ROWS, done: ROWS, blocking: true })
    const counted = progress.filter((p) => !p.ended && p.total === ROWS).map((p) => p.done)
    expect(counted.length).toBeGreaterThan(1)
    expect([...counted].sort((a, b) => a - b)).toEqual(counted)
    for (const p of progress) expect([0, ROWS]).toContain(p.total)
    // The records were the ones the job cut, and the checkpoint its snapshot: both are gone, sent, and this process cut neither.
    expect(cuts.mock.results.filter((cut) => cut.value !== null)).toEqual([])
    expect(snapshots).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(existsSync(nodeDir(away.indexDir, PLAN))).toBe(true)
    expect(existsSync(`${nodeDir(away.indexDir, PLAN)}/seed`)).toBe(false)
    expect(away.notes).toEqual([])

    // The same share in one go, on a twin of the workspace: every file, every shared row, every place and the document agree.
    const here = computer({ text })
    expect(await here.service.share(PLAN)).toEqual({ ok: true })
    expect(documentOf(away, PLAN)).toBe(documentOf(here, PLAN))
    expect(sharedRows(away)).toEqual(sharedRows(here))
    expect(sharedRows(away)).toHaveLength(ROWS)
    expect(placesOf(away)).toEqual(placesOf(here))
    expect(filesOf(away)).toEqual(filesOf(here))
    expect(writtenOf(away)).toEqual(writtenOf(here))
    expect(writtenOf(away).filter((hash) => hash !== null)).toHaveLength(ROWS)
  }, 180_000)

  it('a member who joins starts from the checkpoint the job cut, and holds what the owner typed before and after it', async () => {
    const rows = 320
    const { jobs } = childJobs()
    hosts.push(jobs)
    const owner = computer({ text: planOf(rows), jobs, line: lineOf().line, from: 100 })
    const joiner = computer({ text: EMPTY_WORKSPACE, who: 'bea' })
    // The line drops once the relay has answered and the share has started: the owner types before any record left, so the document is past the job's snapshot when the checkpoint is due.
    const shared = owner.service.share(PLAN)
    await until('the relay answers', async () => {
      const reached = await owner.service.reach(9)
      return reached.ok && reached.online
    })
    owner.offline()
    owner.service.unreach(9)
    expect(await shared).toEqual({ ok: true })
    const window = owner.window(PLAN)
    window.type(rowId(2), 0, 'Typed before: ')
    await owner.service.idle()
    const snapshots = vi.spyOn(SharedDocument.prototype, 'snapshot')
    owner.online()
    await until('the first checkpoint is written', () => owner.service.peek(PLAN)?.state.seeded === true, 60_000)
    // The checkpoint was the job's snapshot, which covers the job's records alone: what was typed is the record after them.
    expect(snapshots).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(present(owner.service.peek(PLAN)).state.since.records).toBe(1)
    window.type(rowId(3), 0, 'Typed after: ')
    const invited = await owner.service.invite(PLAN)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await joiner.service.join(invited.link)).toEqual({ ok: true })
    await until('the joiner holds the node', () => joiner.service.peek(PLAN)?.state.stage === 'open', 60_000)
    await until('both documents agree', () => documentOf(owner, PLAN) === documentOf(joiner, PLAN), 60_000)
    expect(present(joiner.service.peek(PLAN)).document.rows()).toHaveLength(rows)
    await until('the joiner’s index holds both edits', () => joiner.text(rowId(3))?.startsWith('Typed after: ') === true, 60_000)
    expect(joiner.text(rowId(2))).toBe('Typed before: Row 2 of the plan, with a *bold* word and as many words as a line of notes holds')
    expect(owner.notes).toEqual([])
    expect(joiner.notes).toEqual([])
  }, 120_000)

  it('stopped midway by a quit, it leaves the node unshared and whole at the next open', async () => {
    const text = planOf(240)
    const held = heldJobs()
    const { line, progress } = lineOf()
    const first = computer({ text, jobs: held.jobs, line, from: 100 })
    const before = { files: filesOf(first), tables: everyTable(first.db) }
    const share = first.service.share(PLAN)
    await held.asked
    // The job is at work: the write waits, its transaction open, and the index's own connection reads the node as shared.
    expect(first.db.inTransaction).toBe(true)
    expect(isShared(first)).toBe(true)
    // It built the document and cut its records, and has not answered: the folder as a stop at that moment leaves it.
    held.build()
    const dir = nodeDir(first.indexDir, PLAN)
    const left = `${first.root}/left-by-the-stop`
    cpSync(dir, left, { recursive: true })
    expect(existsSync(`${left}/doc.db`)).toBe(true)
    expect(existsSync(`${left}/seed/cut.json`)).toBe(true)

    // The app quits: the session finishes its line, which can't wait for the job.
    line.finish()
    expect(await share).toEqual({ ok: false, reason: 'cancelled' })
    expect(held.stopped()).toBe(true)
    expect(first.db.inTransaction).toBe(false)
    expect(progress.at(-1)).toMatchObject({ kind: 'share', ended: true, outcome: 'cancelled' })
    expect(isShared(first)).toBe(false)
    expect(existsSync(dir)).toBe(false)
    expect(everyTable(first.db)).toEqual(before.tables)
    expect(filesOf(first)).toEqual(before.files)
    await first.service.stop()

    // A quit that left the node's folder behind, as a crash does: the next open removes it, and the node is whole and unshared.
    cpSync(left, dir, { recursive: true })
    const next = computer({ text, workspace: first })
    await next.service.settle()
    expect(existsSync(dir)).toBe(false)
    expect(await next.service.nodes()).toEqual([])
    expect(isShared(next)).toBe(false)
    expect(everyTable(next.db)).toEqual(before.tables)
    expect(filesOf(next)).toEqual(before.files)
    // And it can be shared again, in one go this time.
    expect(await next.service.share(PLAN)).toEqual({ ok: true })
    expect(present(next.service.peek(PLAN)).document.rows()).toHaveLength(240)
  }, 60_000)

  it('cancelled from its status line, or its job failing, it changes nothing and says which', async () => {
    const text = planOf(240)
    for (const how of ['cancelled', 'failed'] as const) {
      const held = heldJobs()
      const { line } = lineOf()
      const one = computer({ text, jobs: held.jobs, line, from: 100 })
      const before = { files: filesOf(one), tables: everyTable(one.db) }
      const share = one.service.share(PLAN)
      await held.asked
      // The line's first write is this share: its Cancel is taken while it waits. Otherwise the job's process dies.
      const taken = how === 'cancelled' ? line.cancel(1) : null
      if (how === 'failed') held.answer({ ok: false, error: 'the job’s process stopped (1)' })
      expect(taken).toBe(how === 'cancelled' ? true : null)
      expect(await share).toEqual({ ok: false, reason: how })
      expect(one.db.inTransaction).toBe(false)
      expect(isShared(one)).toBe(false)
      expect(existsSync(nodeDir(one.indexDir, PLAN))).toBe(false)
      expect(everyTable(one.db)).toEqual(before.tables)
      expect(filesOf(one)).toEqual(before.files)
      expect(line.busy).toBe(false)
    }
  }, 60_000)

  it('under the rows it starts from, a share is built here in one go, and asks the jobs process for nothing', async () => {
    const { jobs, forked } = childJobs()
    hosts.push(jobs)
    const { line, progress } = lineOf()
    const one = computer({ text: planOf(60), jobs, line, from: 100 })
    expect(await one.service.share(PLAN)).toEqual({ ok: true })
    expect(forked()).toBe(0)
    expect(progress).toEqual([])
    expect(present(one.service.peek(PLAN)).document.rows()).toHaveLength(60)
  })
})

describe('a start with a node of many rows', () => {
  it(`${ROWS.toLocaleString('en')} rows, shared here or joined: this process is held under 250 ms, no row is read from the document or recorded again, and what changed while Aleph was closed is found`, async () => {
    const { jobs } = childJobs()
    hosts.push(jobs)
    const owner = computer({ text: planOf(ROWS), jobs, line: lineOf().line })
    await shared(owner)
    const joiner = computer({ text: EMPTY_WORKSPACE, who: 'bea', jobs, line: lineOf().line })
    await joined(owner, joiner)
    await until('both documents agree', () => documentOf(owner, PLAN) === documentOf(joiner, PLAN), 60_000)

    /** The computer started again, with the longest hold of its start: the service settled, and its check of the node's rows done. */
    const startAgain = async (one: Member, what: string): Promise<{ again: Member; held: number }> => {
      await one.service.stop()
      const holds = watchHolds()
      const again = computer({ text: '', workspace: one, jobs, line: lineOf().line })
      await again.service.settle()
      await again.service.idle()
      return { again, held: longestOf(holds, what) }
    }

    // A start that finds everything as it left it: the index's rows are read, a hash each, and that is all.
    const started: Member[] = []
    for (const [what, one] of [
      ['start, shared here', owner],
      ['start, joined', joiner],
    ] as const) {
      const tables = everyTable(one.db)
      const reads = vi.spyOn(SharedDocument.prototype, 'rowContent')
      const records = vi.spyOn(SharedDocument.prototype, 'setWritten')
      const { again, held } = await startAgain(one, what)
      expect(held).toBeLessThan(onTheMac(250))
      expect(reads).not.toHaveBeenCalled()
      expect(records).not.toHaveBeenCalled()
      vi.restoreAllMocks()
      expect(everyTable(again.db)).toEqual(tables)
      expect(again.notes).toEqual([])
      started.push(again)
    }
    const [ownerAgain, joinerAgain] = [present(started[0]), present(started[1])]

    // While the joiner's Aleph is closed: the owner types, a row of the node's file is edited, and
    // the joiner's store holds a record whose pass never ran, as a crash between the two leaves it.
    await joinerAgain.service.stop()
    const window = ownerAgain.window(PLAN)
    window.type(rowId(3), 0, 'Typed by the owner: ')
    await ownerAgain.service.idle()
    asSharing(joinerAgain.db, () => updateBlock(joinerAgain.ctx, rowId(2), 'Edited in the file while Aleph was closed', null, { labels: 'keep' }))
    const kept = openSharedDocument(documentPath(nodeDir(joinerAgain.indexDir, PLAN)))
    kept.take(present(ownerAgain.service.peek(PLAN)).document.updatesSince(kept.version()))
    kept.save()
    kept.close()
    const { again: last, held } = await startAgain(joinerAgain, 'start, the document past its settled point')
    expect(held).toBeLessThan(onTheMac(250))
    await until('the index takes the words the record brought', () => last.text(rowId(3)) === `Typed by the owner: ${rowText(3)}`, 60_000)
    expect(last.text(rowId(2))).toBe('Edited in the file while Aleph was closed')
    // The edit made in the file reaches the owner, merged as any outside edit is.
    await until('the owner takes the edit', () => ownerAgain.text(rowId(2)) === 'Edited in the file while Aleph was closed', 60_000)
    await until('both documents agree', () => documentOf(ownerAgain, PLAN) === documentOf(last, PLAN), 60_000)
    expect(last.notes).toEqual([])
    expect(ownerAgain.notes).toEqual([])
  }, 240_000)
})

describe('a later checkpoint of a node of many rows', () => {
  /** Makes the node's next checkpoint due, as 5,000 records since the last make it (D28), with one more typed. */
  const makeDue = (owner: Member, type: () => void): void => {
    present(owner.service.peek(PLAN)).state.since.records = 5000
    type()
  }
  const written = (owner: Member): boolean => present(owner.service.peek(PLAN)).state.since.records < 5000

  it(`${ROWS.toLocaleString('en')} rows: the snapshot is cut in the jobs process, this process held under 250 ms, and it is the snapshot this process would have cut`, async () => {
    const { jobs, forked } = childJobs()
    hosts.push(jobs)
    const owner = computer({ text: planOf(ROWS), jobs, line: lineOf().line })
    await shared(owner)
    expect(forked()).toBe(1)
    const window = owner.window(PLAN)
    const snapshots = vi.spyOn(SharedDocument.prototype, 'snapshot')
    const taken = vi.spyOn(CheckpointAway.prototype, 'take')
    const holds = watchHolds()
    makeDue(owner, () => {
      window.type(rowId(2), 0, 'Typed before the checkpoint: ')
    })
    await until('the checkpoint is written', () => written(owner), 60_000)
    expect(longestOf(holds, 'checkpoint')).toBeLessThan(onTheMac(250))
    expect(forked()).toBe(2)
    expect(snapshots).not.toHaveBeenCalled()
    const cut = taken.mock.results.map((result) => result.value as ReturnType<CheckpointAway['take']>).find((value) => value !== null)
    vi.restoreAllMocks()
    // The job's snapshot against this process's own: the same document at the same point.
    const node = present(owner.service.peek(PLAN))
    expect(readSnapshot(present(cut).snapshot)).toEqual(readSnapshot(node.document.snapshot()))
    // It covers every record heard before it, and is itself the next.
    expect(present(cut).covers).toBe(node.state.heard.record - 1)
    expect(node.state.since).toEqual({ records: 0, bytes: 0 })
    expect(existsSync(`${nodeDir(owner.indexDir, PLAN)}/checkpoint.snapshot`)).toBe(false)
    // A member who joins starts from it.
    const joiner = computer({ text: EMPTY_WORKSPACE, who: 'bea' })
    await joined(owner, joiner)
    await until('both documents agree', () => documentOf(owner, PLAN) === documentOf(joiner, PLAN), 60_000)
    expect(joiner.text(rowId(2))).toBe(`Typed before the checkpoint: ${rowText(2)}`)
    expect(owner.notes).toEqual([])
    expect(joiner.notes).toEqual([])
  }, 180_000)

  it('goes on taking and sending while the job runs; stopped midway, it leaves the node whole and no file at the next open, where it is cut again', async () => {
    const held = heldJobs()
    const { line } = lineOf()
    const owner = computer({ text: planOf(240), jobs: held.jobs, line, from: 100 })
    const share = owner.service.share(PLAN)
    await held.next('share')
    held.answer(held.build())
    expect(await share).toEqual({ ok: true })
    await until('the first checkpoint is written', () => owner.service.peek(PLAN)?.state.seeded === true, 60_000)
    const window = owner.window(PLAN)
    const snapshots = vi.spyOn(SharedDocument.prototype, 'snapshot')
    makeDue(owner, () => {
      window.type(rowId(2), 0, 'Typed before the cut: ')
    })
    await held.next('checkpoint')
    // The job is at work, and the node goes on: what is typed now is sent, and counts toward the checkpoint after this one.
    const node = present(owner.service.peek(PLAN))
    expect(node.away.making).toBe(true)
    window.type(rowId(3), 0, 'Typed during the cut: ')
    await until('the record typed during the cut is acknowledged', () => node.state.since.records === 5002, 60_000)
    // The job wrote its file and has not answered when the app quits.
    held.build()
    const file = `${nodeDir(owner.indexDir, PLAN)}/checkpoint.snapshot`
    expect(existsSync(file)).toBe(true)
    const before = documentOf(owner, PLAN)
    await owner.service.stop()
    expect(held.stopped()).toBe(true)
    expect(existsSync(file)).toBe(false)
    expect(snapshots).not.toHaveBeenCalled()
    vi.restoreAllMocks()

    // A stop that left the file behind, as a crash does: the next open removes it, the node is whole, and the checkpoint is cut again.
    writeFileSync(file, new Uint8Array([1, 2, 3]))
    const again = computer({ text: '', workspace: owner, jobs: held.jobs, line, from: 100 })
    await again.service.settle()
    await again.service.idle()
    expect(existsSync(file)).toBe(false)
    expect(documentOf(again, PLAN)).toBe(before)
    expect(again.text(rowId(3))).toBe(`Typed during the cut: ${rowText(3)}`)
    await held.next('checkpoint')
    held.answer(held.build())
    await until('the checkpoint is written', () => written(again), 60_000)
    expect(present(again.service.peek(PLAN)).state.since).toEqual({ records: 0, bytes: 0 })
    const joiner = computer({ text: EMPTY_WORKSPACE, who: 'bea' })
    await joined(again, joiner)
    await until('both documents agree', () => documentOf(again, PLAN) === documentOf(joiner, PLAN), 60_000)
    expect(joiner.text(rowId(2))).toBe(`Typed before the cut: ${rowText(2)}`)
    expect(joiner.text(rowId(3))).toBe(`Typed during the cut: ${rowText(3)}`)
    expect(again.notes).toEqual([])
  }, 60_000)

  it('whose job fails is noted and not cut here in its place: the records stay, and the node goes on', async () => {
    const held = heldJobs()
    const owner = computer({ text: planOf(240), jobs: held.jobs, line: lineOf().line, from: 100 })
    const share = owner.service.share(PLAN)
    await held.next('share')
    held.answer(held.build())
    expect(await share).toEqual({ ok: true })
    await until('the first checkpoint is written', () => owner.service.peek(PLAN)?.state.seeded === true, 60_000)
    const window = owner.window(PLAN)
    const snapshots = vi.spyOn(SharedDocument.prototype, 'snapshot')
    makeDue(owner, () => {
      window.type(rowId(2), 0, 'Typed before the cut: ')
    })
    await held.next('checkpoint')
    held.answer({ ok: false, error: 'the job’s process stopped (1)' })
    await until('the failure is noted', () => owner.notes.length > 0, 60_000)
    expect(owner.notes).toEqual(['[sharing] checkpoint: job'])
    window.type(rowId(3), 0, 'Typed after it failed: ')
    const node = present(owner.service.peek(PLAN))
    await until('the next record is acknowledged', () => node.state.since.records === 5002, 60_000)
    expect(snapshots).not.toHaveBeenCalled()
    expect(owner.notes).toHaveLength(1)
  }, 60_000)
})

describe('a node of many rows, joined', () => {
  it(`${ROWS.toLocaleString('en')} rows are made in slices on the write line, this process held under 250 ms, and end as a join made in one go ends`, async () => {
    const { jobs } = childJobs()
    hosts.push(jobs)
    const owner = computer({ text: planOf(ROWS), jobs, line: lineOf().line })
    await shared(owner)
    const { line, progress } = lineOf()
    const sliced = computer({ text: EMPTY_WORKSPACE, who: 'bea', jobs, line })
    const imports = vi.spyOn(loro.LoroDoc.prototype, 'import')
    const holds = watchHolds()
    await joined(owner, sliced)
    holds.mark('the rows are made')
    expect(longestOf(holds, 'join')).toBeLessThan(onTheMac(250))
    // The checkpoint was taken whole: no import told every row of it as changed.
    expect(imports.mock.calls.filter(([bytes]) => bytes.length > 100_000)).toEqual([])
    vi.restoreAllMocks()

    // One large write the window heard of, with its count, that blocks and takes no cancel.
    expect(new Set(progress.map((p) => p.kind))).toEqual(new Set(['join']))
    expect(new Set(progress.map((p) => p.id)).size).toBe(1)
    expect(progress.every((p) => !p.cancellable && p.blocking)).toBe(true)
    expect(progress.at(-1)).toMatchObject({ ended: true, outcome: 'done', total: ROWS, done: ROWS })
    const counted = progress.filter((p) => !p.ended).map((p) => p.done)
    expect(counted.length).toBeGreaterThan(1)
    expect([...counted].sort((a, b) => a - b)).toEqual(counted)

    // The same join in one go, by a member with no write line: every row, its place, its times, the file and the records agree.
    const whole = computer({ text: EMPTY_WORKSPACE, who: 'cai' })
    await joined(owner, whole)
    await until(
      'the three documents agree',
      () => documentOf(sliced, PLAN) === documentOf(whole, PLAN) && documentOf(sliced, PLAN) === documentOf(owner, PLAN),
      60_000,
    )
    expect(sharedRows(sliced)).toEqual(sharedRows(whole))
    expect(sharedRows(sliced)).toHaveLength(ROWS)
    expect(rowsOf(sliced)).toEqual(rowsOf(whole))
    // A joined node lands in no file (docs/plans/network.md, rule 13): placed, each writes the owner's file.
    for (const one of [sliced, whole]) one.place(PLAN)
    expect(sliced.sharedFile(PLAN)).toBe(whole.sharedFile(PLAN))
    expect(sliced.sharedFile(PLAN)).toBe(owner.sharedFile(PLAN))
    expect(writtenOf(sliced)).toEqual(writtenOf(whole))
    expect(writtenOf(sliced).filter((hash) => hash !== null)).toHaveLength(ROWS)
    // What the owner types next reaches both, through the pass of a node whose rows need no check.
    owner.window(PLAN).type(rowId(2), 0, 'Typed after they joined: ')
    for (const one of [sliced, whole]) await until('the index takes the words', () => one.text(rowId(2)) === `Typed after they joined: ${rowText(2)}`, 60_000)
    expect(owner.notes).toEqual([])
    expect(sliced.notes).toEqual([])
    expect(whole.notes).toEqual([])
  }, 240_000)

  it('refused midway, it leaves the workspace without the node and says so; a quit midway runs it to its end; and the next open lands what a stop left', async () => {
    const rows = 320
    const owner = computer({ text: planOf(rows) })
    await shared(owner)
    const { line, progress } = lineOf()
    const joiner = computer({ text: EMPTY_WORKSPACE, who: 'bea', jobs: heldJobs().jobs, line, from: 100 })
    const before = { files: filesOf(joiner), tables: everyTable(joiner.db) }
    // The 150th row's text can't be read, as a step that throws for any reason: the write rolls back.
    const real = SharedDocument.prototype.rowContent
    let reads = 0
    vi.spyOn(SharedDocument.prototype, 'rowContent').mockImplementation(function (this: SharedDocument, id, labelOf) {
      if (this === joiner.service.peek(PLAN)?.document && ++reads === 150) throw new Error('refused')
      return real.call(this, id, labelOf)
    })
    const invited = await owner.service.invite(PLAN)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await joiner.service.join(invited.link)).toEqual({ ok: true })
    await until('the write ended', () => progress.at(-1)?.ended === true, 60_000)
    await joiner.service.idle()
    vi.restoreAllMocks()
    expect(progress.at(-1)).toMatchObject({ kind: 'join', ended: true, outcome: 'failed', cancellable: false })
    expect(joiner.db.inTransaction).toBe(false)
    expect(everyTable(joiner.db)).toEqual(before.tables)
    expect(filesOf(joiner)).toEqual(before.files)
    expect(joiner.notes).toEqual(['[sharing] join: rows'])
    // The document holds the node, and the join is not tried again in this run, whatever arrives.
    const node = present(joiner.service.peek(PLAN))
    expect(node.state.stage).toBe('joining')
    expect(node.document.size()).toBe(rows)
    owner.window(PLAN).type(rowId(2), 0, 'Typed while it waits: ')
    await until(
      'the record reaches the joiner’s document',
      () => node.document.rowContent(rowId(2), () => 'a node') === `Typed while it waits: ${rowText(2)}`,
      60_000,
    )
    await joiner.service.idle()
    expect(node.state.stage).toBe('joining')
    expect(progress.filter((p) => p.ended)).toHaveLength(1)

    // The next open makes the rows, with nothing more from the relay to start it.
    await joiner.service.stop()
    const again = computer({ text: '', workspace: joiner, jobs: heldJobs().jobs, line: lineOf().line, from: 100 })
    again.offline()
    await again.service.settle()
    await until('the node landed', () => again.service.peek(PLAN)?.state.stage === 'open', 60_000)
    await again.service.idle()
    expect(sharedRows(again)).toHaveLength(rows)
    expect(again.text(rowId(2))).toBe(`Typed while it waits: ${rowText(2)}`)
    expect(again.text(rowId(3))).toBe(rowText(3))
    expect(again.notes).toEqual([])

    // A quit while the rows are being made: the session finishes its line, and the write runs to its end in that task.
    const quit: { made: number | null; after: LongWriteProgress | undefined; db: Member['db'] | null } = { made: null, after: undefined, db: null }
    const finishing = lineOf((line) => {
      if (quit.made !== null || quit.db?.inTransaction !== true || !line.busy) return
      // The rows the write's first slice made, read inside its transaction.
      quit.made = quit.db.prepare('SELECT count(*) FROM shared_blocks').pluck().get() as number
      // Once that slice has ended, as a quit between two slices finds the line.
      queueMicrotask(() => {
        line.finish()
        quit.after = finishing.progress.at(-1)
      })
    })
    const third = computer({ text: EMPTY_WORKSPACE, who: 'cai', jobs: heldJobs().jobs, line: finishing.line, from: 100 })
    quit.db = third.db
    await joined(owner, third)
    expect(quit.made).toBeLessThan(rows)
    expect(quit.after).toMatchObject({ kind: 'join', ended: true, outcome: 'done', done: rows })
    expect(sharedRows(third)).toHaveLength(rows)
    // Both joiners made their rows from the node's checkpoint: every row, its place and its times agree. The row typed in
    // since reached this one as a record after it, which its first pass writes.
    const others = (one: Member): unknown[] => rowsOf(one).filter((row) => (row as { id: string }).id !== rowId(2))
    expect(others(third)).toEqual(others(again))
    await until('the index takes the record after the checkpoint', () => third.text(rowId(2)) === `Typed while it waits: ${rowText(2)}`, 60_000)
    expect(third.notes).toEqual([])
  }, 120_000)
})
