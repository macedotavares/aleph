// The open job in a child process of the tests' own (EA15b part 8,
// `electron/main/open-heap.test.ts`): what the jobs process does in the app,
// a plain node fork does here, so the test measures the main side's heap
// with the load truly elsewhere. Run under tsx; argv[2] is the job as JSON.

import { runOpenJob, type OpenJob } from '../electron/main/open-job.js'

const job = JSON.parse(process.argv[2]!) as OpenJob
try {
  const opened = runOpenJob(job, () => {})
  process.send!({ ok: true, opened })
} catch (err) {
  process.send!({ ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) })
}
