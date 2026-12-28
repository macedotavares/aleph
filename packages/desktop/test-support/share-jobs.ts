// The jobs process for a test of a large shared node (docs/plans/shared-node.md,
// step 6; `electron/main/sharing/big-node.test.ts`).
//
// `childJobs` is the app's own host (`startWorkspaceJobs`) over child
// processes of the test's: each job runs in a plain node fork under tsx
// (`share-job-child.ts`), so the build is truly off the test's process and
// the time that process is held can be measured. `heldJobs` is a host whose
// jobs wait for the test's word, for a share or a checkpoint stopped midway.

import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runCheckpointJob } from '../electron/main/sharing/checkpoint-job.js'
import { runShareJob } from '../electron/main/sharing/share-job.js'
import {
  startWorkspaceJobs,
  type JobChild,
  type JobReply,
  type JobRequest,
  type JobResult,
  type WorkspaceJob,
  type WorkspaceJobs,
} from '../electron/main/workspace-jobs.js'

/** The app's jobs host over node forks, and how many it forked. */
export function childJobs(): { jobs: WorkspaceJobs; forked: () => number } {
  const runner = fileURLToPath(new URL('share-job-child.ts', import.meta.url))
  let forked = 0
  const jobs = startWorkspaceJobs('', (): JobChild => {
    forked++
    const child = fork(runner, [], { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
    /** The job, kept until the child says it listens: a message sent sooner finds no listener. */
    let waiting: unknown = null
    let ready = false
    return {
      postMessage(message) {
        if (ready) child.send(message as JobRequest)
        else waiting = message
      },
      on(_event, listener) {
        child.on('message', (reply: JobReply) => {
          if (reply.type === 'progress' && reply.progress.phase === 'ready') {
            ready = true
            if (waiting !== null) child.send(waiting as JobRequest)
            return
          }
          listener(reply)
        })
      },
      once(_event, listener) {
        child.once('exit', (code) => {
          listener(code ?? 1)
        })
      },
      kill() {
        child.kill()
      },
    }
  })
  return { jobs, forked: () => forked }
}

/** A jobs host for a test that stops a job midway: each job waits for the test, which runs it here, answers it, or does both. */
export interface HeldJobs {
  jobs: WorkspaceJobs
  /** Resolved once the first job was asked for. */
  asked: Promise<WorkspaceJob>
  /** Resolved once a job of `kind` waits that no earlier call was given. */
  next: (kind: WorkspaceJob['kind']) => Promise<WorkspaceJob>
  /** Whether the last job asked for was stopped by its caller. */
  stopped: () => boolean
  /** Runs the last job asked for in this process, as the jobs process would, without answering: what a stop finds when the job had ended. Its answer, for `answer`. */
  build: () => JobResult
  /** Answers the last job asked for. */
  answer: (result: JobResult) => void
}

export function heldJobs(): HeldJobs {
  const jobs: Array<{ job: WorkspaceJob; settle: (result: JobResult) => void; stopped: boolean; given: boolean }> = []
  const waiting: Array<{ kind: WorkspaceJob['kind']; tell: (job: WorkspaceJob) => void }> = []
  /** Gives each waiting call the first job of its kind no call was given. */
  const give = (): void => {
    for (const wait of [...waiting]) {
      const held = jobs.find((one) => one.job.kind === wait.kind && !one.given)
      if (held === undefined) continue
      held.given = true
      waiting.splice(waiting.indexOf(wait), 1)
      wait.tell(held.job)
    }
  }
  let tellFirst: (job: WorkspaceJob) => void = () => undefined
  const asked = new Promise<WorkspaceJob>((resolve) => {
    tellFirst = resolve
  })
  const last = (): (typeof jobs)[number] => {
    const held = jobs.at(-1)
    if (held === undefined) throw new Error('no job was asked for')
    return held
  }
  return {
    asked,
    next: (kind) =>
      new Promise<WorkspaceJob>((tell) => {
        waiting.push({ kind, tell })
        give()
      }),
    stopped: () => last().stopped,
    build() {
      const { job } = last()
      if (job.kind === 'share') return { ok: true, shared: runShareJob(job, () => undefined) }
      if (job.kind === 'checkpoint') return { ok: true, checkpoint: runCheckpointJob(job) }
      throw new Error(`no job of this kind runs here: ${job.kind}`)
    },
    answer(result) {
      last().settle(result)
    },
    jobs: {
      run(job) {
        let settle: (result: JobResult) => void = () => undefined
        const done = new Promise<JobResult>((resolve) => {
          settle = resolve
        })
        const held = { job, settle, stopped: false, given: false }
        jobs.push(held)
        if (jobs.length === 1) tellFirst(job)
        give()
        return {
          done,
          stop() {
            held.stopped = true
            settle({ ok: false, error: 'stopped' })
          },
        }
      },
      stop() {
        for (const held of jobs) held.stopped = true
      },
    },
  }
}
