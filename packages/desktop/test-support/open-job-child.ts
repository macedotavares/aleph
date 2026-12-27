// The open job in a child process of the tests' own (EA15b part 8,
// `electron/main/open-heap.test.ts`): what the jobs process does in the app,
// a plain node fork does here, so the test measures the main side's heap
// with the load truly elsewhere. Run under tsx; argv[2] is the job as JSON.

import { runOpenJob, type OpenJob } from '../electron/main/open-job.js'
import { present } from '@aleph/shared'

function report(message: object): void {
  if (process.send === undefined) throw new Error('expected a parent process')
  process.send(message)
}

const job = JSON.parse(present(process.argv[2])) as OpenJob
try {
  const opened = await runOpenJob(job, () => {})
  report({ ok: true, opened })
} catch (err) {
  report({ ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) })
}
