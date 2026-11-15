// The process a workspace's large job runs in (EA15b, part 8,
// `./workspace-jobs.ts`): an Electron utility process with a V8 heap of its
// own, forked for one job, which it runs, answers, and exits. The job reads
// what it needs from the disk itself.

import { buildBehind } from './rebuild-behind.js'
import type { JobReply, JobRequest, WorkspaceJob } from './workspace-jobs.js'

const port = process.parentPort
const reply = (message: JobReply) => port.postMessage(message)

function run(job: WorkspaceJob): void {
  switch (job.kind) {
    case 'rebuild':
      buildBehind(job)
  }
}

port.once('message', (event) => {
  const { job } = event.data as JobRequest
  try {
    run(job)
    reply({ type: 'done', result: { ok: true } })
  } catch (err) {
    reply({ type: 'done', result: { ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) } })
  }
  // The process waits to be killed: the host ends it once the answer lands,
  // and the heap the job held goes with it. An exit here could drop the
  // answer before the port flushes it.
})
