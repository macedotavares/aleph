// A walk that goes many steps in one test holds memory the app never does
// (docs/testing.md, Memory): better-sqlite3 frees a prepared statement's
// native memory only when its JS handle is collected, and the handles are few
// bytes each, so V8 waits for a collection while the statements behind them
// reach gigabytes (2.6 GB at 900 steps of `outline-edit.test.ts`, with a
// 40 MB heap). A walk calls `letGo()` every few steps: it yields to the event
// loop, then collects.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

// The guard's workers don't start with `--expose-gc`; the flag is taken at
// runtime and the collector reached through a new context.
setFlagsFromString('--expose-gc')
const collect = runInNewContext('gc') as () => void

export async function letGo(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve))
  collect()
}
