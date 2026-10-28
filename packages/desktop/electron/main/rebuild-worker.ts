// The thread that builds a fresh index behind the window (EA11,
// `./rebuild-behind.ts`): one build, then it answers and ends.

import { parentPort, workerData } from 'node:worker_threads'
import { buildBehind, type RebuildJob, type Rebuilt } from './rebuild-behind.js'

const port = parentPort!
try {
  buildBehind(workerData as RebuildJob)
  port.postMessage({ ok: true } satisfies Rebuilt)
} catch (err) {
  port.postMessage({ ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) } satisfies Rebuilt)
}
