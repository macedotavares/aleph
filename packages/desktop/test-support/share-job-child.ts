// The jobs process as a child process of the tests' own
// (docs/plans/shared-node.md, step 6; `electron/main/sharing/big-node.test.ts`):
// what Electron's utility process does in the app (`electron/main/jobs-worker.ts`),
// a plain node fork does here, so a test measures how long the main side is
// held with the build of a shared node's document truly elsewhere. Run under
// tsx; it takes one job as a message, tells its progress, answers, and waits
// to be killed, as the worker does.

import { runCheckpointJob } from '../electron/main/sharing/checkpoint-job.js'
import { runShareJob } from '../electron/main/sharing/share-job.js'
import type { JobReply, JobRequest, JobResult, WorkspaceJob } from '../electron/main/workspace-jobs.js'

function reply(message: JobReply): void {
  if (process.send === undefined) throw new Error('expected a parent process')
  process.send(message)
}

/** The sharing folder's jobs, as the worker runs them. */
function run(job: WorkspaceJob): JobResult {
  if (job.kind === 'checkpoint') return { ok: true, checkpoint: runCheckpointJob(job) }
  if (job.kind !== 'share') throw new Error(`no job of this kind runs here: ${job.kind}`)
  const shared = runShareJob(job, (progress) => {
    reply({ type: 'progress', progress })
  })
  return { ok: true, shared }
}

process.once('message', (request: JobRequest) => {
  try {
    reply({ type: 'done', result: run(request.job) })
  } catch (err) {
    // why: the error is the job's answer, as in the worker.
    reply({ type: 'done', result: { ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) } })
  }
})
// The parent hears the child is ready to take its job.
reply({ type: 'progress', progress: { phase: 'ready' } })
