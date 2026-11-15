// The workspace's large jobs' host (EA15b, part 8, `./workspace-jobs.ts`):
// one job at a time in a process forked for it, a stop kills it, a process
// that dies first answers a failure, and the queue moves on either way.

import { describe, expect, it, vi } from 'vitest'
import type { JobChild, JobReply, JobRequest, WorkspaceJob } from './workspace-jobs.js'
import { startWorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ utilityProcess: { fork: () => { throw new Error('tests fork no process') } } }))

const JOB: WorkspaceJob = { kind: 'rebuild', dir: '/tmp/x', name: 'index.db.behind', text: '', trash: '', zone: 'UTC' }

/** A fake process the test drives: what it was sent, and hands to answer with. */
function fakeChild() {
  let onMessage: (reply: JobReply) => void = () => {}
  let onExit: (code: number) => void = () => {}
  const sent: JobRequest[] = []
  let killed = false
  const child: JobChild = {
    postMessage: message => void sent.push(message as JobRequest),
    on: (_event, listener) => {
      onMessage = listener
    },
    once: (_event, listener) => {
      onExit = listener
    },
    kill: () => {
      killed = true
      onExit(1)
    },
  }
  return {
    child,
    sent,
    wasKilled: () => killed,
    answer: (reply: JobReply) => onMessage(reply),
    exit: (code: number) => onExit(code),
  }
}

describe('the workspace jobs host', () => {
  it('runs a job in a forked process and answers its result', async () => {
    const fake = fakeChild()
    const jobs = startWorkspaceJobs('unused', () => fake.child)
    const phases: string[] = []
    const run = jobs.run(JOB, p => void phases.push(p.phase))
    expect(fake.sent).toEqual([{ job: JOB }])
    fake.answer({ type: 'progress', progress: { phase: 'load' } })
    fake.answer({ type: 'done', result: { ok: true } })
    await expect(run.done).resolves.toEqual({ ok: true })
    expect(phases).toEqual(['load'])
    // The job's heap goes with its process: killed once the answer lands.
    expect(fake.wasKilled()).toBe(true)
  })

  it('runs one at a time: the second waits for the first to end', async () => {
    const children = [fakeChild(), fakeChild()]
    let forks = 0
    const jobs = startWorkspaceJobs('unused', () => children[forks++]!.child)
    const first = jobs.run(JOB)
    const second = jobs.run(JOB)
    expect(forks).toBe(1)
    children[0]!.answer({ type: 'done', result: { ok: true } })
    children[0]!.exit(0)
    await first.done
    expect(forks).toBe(2)
    children[1]!.answer({ type: 'done', result: { ok: true } })
    await expect(second.done).resolves.toEqual({ ok: true })
  })

  it('a process that dies first answers a failure, and the queue moves on', async () => {
    const children = [fakeChild(), fakeChild()]
    let forks = 0
    const jobs = startWorkspaceJobs('unused', () => children[forks++]!.child)
    const first = jobs.run(JOB)
    const second = jobs.run(JOB)
    children[0]!.exit(137)
    await expect(first.done).resolves.toEqual({ ok: false, error: "the job's process stopped (137)" })
    children[1]!.answer({ type: 'done', result: { ok: true } })
    await expect(second.done).resolves.toEqual({ ok: true })
  })

  it('a stop kills the running process and skips a queued job', async () => {
    const fake = fakeChild()
    const jobs = startWorkspaceJobs('unused', () => fake.child)
    const running = jobs.run(JOB)
    const queued = jobs.run(JOB)
    queued.stop()
    running.stop()
    expect(fake.wasKilled()).toBe(true)
    await expect(running.done).resolves.toEqual({ ok: false, error: 'stopped' })
    await expect(queued.done).resolves.toEqual({ ok: false, error: 'stopped' })
  })

  it("the host's stop ends whatever runs or waits", async () => {
    const fake = fakeChild()
    const jobs = startWorkspaceJobs('unused', () => fake.child)
    const running = jobs.run(JOB)
    const queued = jobs.run(JOB)
    jobs.stop()
    expect(fake.wasKilled()).toBe(true)
    await expect(running.done).resolves.toEqual({ ok: false, error: 'stopped' })
    await expect(queued.done).resolves.toEqual({ ok: false, error: 'stopped' })
    // Asked after the stop: answered, never run.
    await expect(jobs.run(JOB).done).resolves.toEqual({ ok: false, error: 'stopped' })
  })
})
