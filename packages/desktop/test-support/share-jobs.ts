// The jobs process for a test of a large share (docs/plans/shared-node.md,
// step 6; `electron/main/sharing/big-share.test.ts`).
//
// `childJobs` is the app's own host (`startWorkspaceJobs`) over child
// processes of the test's: each job runs in a plain node fork under tsx
// (`share-job-child.ts`), so the build is truly off the test's process and
// the time that process is held can be measured. `heldJobs` is a host whose
// job waits for the test's word, for a share stopped midway.

import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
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

/** A jobs host for a test that stops a share midway: its one job waits for the test, which runs it here, answers it, or does both. */
export interface HeldJobs {
  jobs: WorkspaceJobs
  /** Resolved once a job was asked for. */
  asked: Promise<WorkspaceJob>
  /** Whether the job was stopped by its caller. */
  stopped: () => boolean
  /** Runs the job in this process, as the jobs process would, without answering: what a stop finds when the job had ended. */
  build: () => void
  /** Answers the job. */
  answer: (result: JobResult) => void
}

export function heldJobs(): HeldJobs {
  let job: WorkspaceJob | null = null
  let stopped = false
  let settle: (result: JobResult) => void = () => undefined
  let tellAsked: (job: WorkspaceJob) => void = () => undefined
  const asked = new Promise<WorkspaceJob>((resolve) => {
    tellAsked = resolve
  })
  return {
    asked,
    stopped: () => stopped,
    build() {
      if (job?.kind !== 'share') throw new Error('no share job was asked for')
      runShareJob(job, () => undefined)
    },
    answer(result) {
      settle(result)
    },
    jobs: {
      run(asked) {
        job = asked
        const done = new Promise<JobResult>((resolve) => {
          settle = resolve
        })
        tellAsked(asked)
        return {
          done,
          stop() {
            stopped = true
            settle({ ok: false, error: 'stopped' })
          },
        }
      },
      stop() {
        stopped = true
      },
    },
  }
}
