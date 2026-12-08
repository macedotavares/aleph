// E28's counting test (EA15b part 8, docs/plans/ea15-the-budgets.md): the
// main process never holds the whole workspace in memory at an open. A
// workspace of 100,000 blocks opens with the load in a child process — a
// plain node fork standing for the jobs process — and the main side's heap
// is sampled through the whole open and held to a bound. Before part 8 the
// load ran here and held the files' text, the join and the parse (the main
// process and its worker threads share one 4 GB cage, and a million blocks
// ran out of it); now the main side holds the session's own structures
// alone, whatever the workspace's size.
//
// On demand, with the perf suite: ALEPH_PERF=1 (pnpm test:perf open-heap).
// The run takes about a minute: the child loads 100k blocks.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fork } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import type { JobResult, WorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const BLOCKS = Number(process.env['ALEPH_PERF_OPEN_BLOCKS'] ?? 100_000)

/**
 * The bound on the main side's heap growth through the open, in MiB. The
 * session's own structures at 100k measure about 40 MiB (the document's
 * seed plan, the records, the caches); the folder's text alone is about
 * 45 MiB, so holding it here would break the bound.
 */
const BOUND_MIB = Number(process.env['ALEPH_PERF_OPEN_BOUND'] ?? 128)

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-open-heap-'))
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

/** A workspace of `n` blocks under Home, written as the files hold one. */
function grow(folder: string, n: number): void {
  const lines = [
    '* Root',
    ':PROPERTIES:',
    ':ID: 00000000-0000-0000-0000-000000000001',
    ':CREATED: [2026-10-05 Mon 09:00]',
    ':END:',
    '** Home',
    ':PROPERTIES:',
    ':ID: 00000000-0000-0000-0000-000000000008',
    ':CREATED: [2026-10-05 Mon 09:00]',
    ':END:',
  ]
  for (let i = 0; i < n; i++) {
    const id = `aa000000-0000-4000-a000-${String(i).padStart(12, '0')}`
    lines.push(
      `*** Note ${i}, with enough words that the file weighs what a page of notes weighs`,
      ':PROPERTIES:',
      `:ID: ${id}`,
      ':CREATED: [2026-10-05 Mon 09:00]',
      ':END:',
      `A line of body text under note ${i}, the kind a page of reading notes holds, long enough to count.`,
    )
  }
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'home.org'), `${lines.join('\n')}\n`)
}

/** The jobs host as a real child process: node with tsx, running the same open job. */
function childHost(): WorkspaceJobs {
  const runner = fileURLToPath(new URL('../../test-support/open-job-child.ts', import.meta.url))
  return {
    run(job) {
      const child = fork(runner, [JSON.stringify(job)], {
        execArgv: ['--import', 'tsx'],
        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      })
      let settle: (r: JobResult) => void = () => {}
      const done = new Promise<JobResult>(resolve => {
        settle = r => {
          settle = () => {}
          resolve(r)
        }
      })
      child.once('message', m => { settle(m as JobResult) })
      child.once('exit', code => { settle({ ok: false, error: `the child stopped (${String(code)})` }) })
      return { done, stop: () => void child.kill() }
    },
    stop() { /* a stand-in job: nothing to stop */ },
  }
}

describe.skipIf(!process.env['ALEPH_PERF'])('the open holds the main process to a bound (E28, pnpm test:perf)', () => {
  it(
    `a first open of ${BLOCKS.toLocaleString('en')} blocks grows this process's heap under ${BOUND_MIB} MiB`,
    async () => {
      const folder = join(root, 'workspace')
      grow(folder, BLOCKS)
      global.gc?.()
      const baseline = process.memoryUsage().heapUsed
      let peak = baseline
      const sampler = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage().heapUsed)
      }, 25)
      try {
        const s = createWorkspaceSession(
          join(root, 'app'),
          'build-1',
          undefined,
          undefined,
          undefined,
          null,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          childHost(),
        )
        session = s
        s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' })
        expect(s.getStatus().status).toBe('opening')
        await vi.waitFor(() => { expect(s.getStatus().status).toBe('ready') }, { timeout: 240_000, interval: 250 })
        // A beat of the open session, so the first reads and ticks count too.
        await new Promise(resolve => setTimeout(resolve, 1_000))
        peak = Math.max(peak, process.memoryUsage().heapUsed)
      } finally {
        clearInterval(sampler)
      }
      const grew = (peak - baseline) / (1 << 20)
      console.log(`[open-heap] ${BLOCKS.toLocaleString('en')} blocks: the main side's heap grew ${grew.toFixed(1)} MiB through the open (bound ${BOUND_MIB})`)
      expect(grew).toBeLessThan(BOUND_MIB)
    },
    300_000,
  )
})
