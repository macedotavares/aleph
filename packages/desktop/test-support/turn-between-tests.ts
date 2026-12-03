// vitest goes from one test to the next without a turn of the event loop,
// so a file of tests that each work for seconds without yielding holds its
// worker for minutes: reload.test.ts's 27 tests "after one edit" and the walk
// after them held one for 144 s in the cloud on 2026-12-03. vitest's calls to
// the main process time out a minute after they are sent, and their answers
// are read only when the loop turns, so the run failed with
// `Timeout calling "onTaskUpdate"`, naming no test
// (macedotavares/aleph-backlog#1268). Each test now ends with a turn, so only
// a test alone can hold its worker, and none comes near a minute.
// `node:timers/promises` is the real clock's, whatever a test fakes.
import { setImmediate } from 'node:timers/promises'
import { afterEach } from 'vitest'

afterEach(async () => {
  await setImmediate()
})
