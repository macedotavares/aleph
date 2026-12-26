// A node of many rows, shared (docs/plans/shared-node.md, step 6: past 500
// rows the build and the first checkpoint run in the jobs process on the
// long-write line). Built in the main process, 5,000 rows held it 1.8 s and
// 10,000 rows 3.1 to 5.4 s.
//
// The first test runs the share as the app does, with the jobs process a
// child process of the test's (`test-support/share-jobs.ts`) and the relay
// step 4's over a real socket, and measures the longest time this process,
// the main process's stand-in, is held from the share's call to the first
// checkpoint's answer. `ALEPH_PERF_SHARE_ROWS` shares another count, and
// `ALEPH_SHARE_MEASURE` names a file the holds are written to.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync, cpSync, existsSync } from 'node:fs'
import { ROOT_BLOCK_ID, HOME_BLOCK_ID, present, type LongWriteProgress } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { onTheMac } from '../../../test-support/on-the-mac.js'
import { childJobs, heldJobs } from '../../../test-support/share-jobs.js'
import { everyTable } from '../../../test-support/twin-writes.js'
import { renderFolder } from '../org-sync/sync.js'
import { WriteLine } from '../services/write-line.js'
import type { WorkspaceJobs } from '../workspace-jobs.js'
import { nodeDir } from './node-store.js'
import { SharedDocument } from './shared-document.js'
import { EMPTY_WORKSPACE, documentOf, heading, member, removeRoots, testActor, until, type Member } from './test-support.js'

const ROWS = Number(process.env['ALEPH_PERF_SHARE_ROWS'] ?? 2000)
const MEASURE = process.env['ALEPH_SHARE_MEASURE']

const PLAN = '019b5a10-0000-7000-8000-0000000c0000'
const NOTES = '019b5a10-0000-7000-8000-0000000d0000'
const rowId = (i: number): string => `019b5a10-0000-7000-8000-${String(i).padStart(12, '0')}`

/** A plan of `rows` rows under Home, itself counted: sections of forty rows, each row a line of notes with a bold word, and a row beside the plan. */
function planOf(rows: number): string {
  const parts = [heading(1, 'Root', ROOT_BLOCK_ID), heading(2, 'Home', HOME_BLOCK_ID), heading(3, 'A plan of many rows', PLAN)]
  for (let i = 1; i < rows; i++) {
    parts.push(
      i % 40 === 1
        ? heading(4, `Section ${String(Math.ceil(i / 40))} of the plan`, rowId(i))
        : heading(5, `Row ${String(i)} of the plan, with a *bold* word and as many words as a line of notes holds`, rowId(i)),
    )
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

/** A workspace's write line, with what it told the windows. */
function lineOf(): { line: WriteLine; progress: LongWriteProgress[] } {
  const progress: LongWriteProgress[] = []
  const line = new WriteLine({
    ready: () => true,
    begin: () => undefined,
    end: () => undefined,
    changed: () => undefined,
    progress: (p) => void progress.push(p),
  })
  return { line, progress }
}

interface Options {
  text: string
  jobs?: WorkspaceJobs
  line?: WriteLine
  who?: 'ana' | 'bea'
  from?: number
  workspace?: Member
}

function computer({ text, jobs, line, who = 'ana', from = 500, workspace }: Options): Member {
  // A computer started again keeps its key store, which a new actor of the tests' would not.
  const actor = workspace?.actor ?? (who === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa'))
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
  const tick = (): void => {
    const now = performance.now()
    if (now - last > (held.at(-1)?.ms ?? 0) || held.length < 5) {
      held = [...held, { ms: Math.round(now - last), at: Math.round(last - began) }].sort((a, b) => b.ms - a.ms).slice(0, 5)
    }
    last = now
    if (on) setImmediate(tick)
  }
  setImmediate(tick)
  return {
    longest: () => held,
    mark: (name) => void marks.push({ name, at: Math.round(performance.now() - began) }),
    marks,
    stop: () => {
      on = false
    },
  }
}

/** What the folder's files would hold, and the index's rows that say what is shared. */
const filesOf = (one: Member): Array<[string, string]> => [...renderFolder(one.db).files].sort(([a], [b]) => (a < b ? -1 : 1))
const sharedRows = (one: Member): unknown[] => one.db.prepare('SELECT block_id, node_id FROM shared_blocks ORDER BY block_id').all()
const placesOf = (one: Member): unknown[] => one.db.prepare('SELECT block_id, parent_id, position FROM placements ORDER BY block_id, parent_id, position').all()
const isShared = (one: Member): boolean => one.db.prepare('SELECT 1 FROM shared_blocks WHERE node_id = ?').get(PLAN) !== undefined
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
    // Shared with no line to the relay: the owner types before any record left, so the document is past the job's snapshot when the checkpoint is due.
    owner.offline()
    expect(await owner.service.share(PLAN)).toEqual({ ok: true })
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
