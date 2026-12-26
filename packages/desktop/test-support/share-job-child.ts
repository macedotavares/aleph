// The jobs process as a child process of the tests' own
// (docs/plans/shared-node.md, step 6; `electron/main/sharing/big-share.test.ts`):
// what Electron's utility process does in the app (`electron/main/jobs-worker.ts`),
// a plain node fork does here, so a test measures how long the main side is
// held with the build of a shared node's document truly elsewhere. Run under
// tsx; it takes one job as a message, tells its progress, answers, and waits
// to be killed, as the worker does.

import { runShareJob, type ShareJob } from '../electron/main/sharing/share-job.js'
import type { JobReply, JobRequest } from '../electron/main/workspace-jobs.js'

function reply(message: JobReply): void {
  if (process.send === undefined) throw new Error('expected a parent process')
  process.send(message)
}

process.once('message', (request: JobRequest) => {
  try {
    const shared = runShareJob(request.job as ShareJob, (progress) => {
      reply({ type: 'progress', progress })
    })
    reply({ type: 'done', result: { ok: true, shared } })
  } catch (err) {
    // why: the error is the job's answer, as in the worker.
    reply({ type: 'done', result: { ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) } })
  }
})
// The parent hears the child is ready to take its job.
reply({ type: 'progress', progress: { phase: 'ready' } })
