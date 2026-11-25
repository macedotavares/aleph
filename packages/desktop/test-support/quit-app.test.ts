// The harnesses' quit lands between turns (`quit-app.ts`). A child process
// stands in for the app's main process: a statement reading rows, a
// `before-quit` that writes as the session's final save does, and the quit
// sent through the inspector from another thread, as Playwright's evaluate
// is, while the statement runs. A function the statement calls holds it
// until the message is sent, so the quit lands inside it every time.

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { quitInApp } from './quit-app.js'

const CHILD = `
const { Worker } = require('node:worker_threads')
const { EventEmitter } = require('node:events')
const Database = require(process.argv[1])
const quit = process.argv[2]
const db = new Database(':memory:')
db.exec('CREATE TABLE t (n INTEGER); CREATE TABLE saved (n INTEGER)')
db.prepare('WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 20000) INSERT INTO t SELECT n FROM c').run()
const app = new EventEmitter()
app.quit = () => app.emit('before-quit')
let outcome = 'no quit'
app.on('before-quit', () => {
  try {
    db.prepare('INSERT INTO saved VALUES (1)').run()
    outcome = 'saved'
  } catch (err) {
    outcome = err.message
  }
})
globalThis.app = app
const sent = new Int32Array(new SharedArrayBuffer(4))
const worker = new Worker(\`
  const { parentPort, workerData } = require('node:worker_threads')
  const session = new (require('node:inspector').Session)()
  session.connectToMainThread()
  parentPort.on('message', () => {
    session.post('Runtime.evaluate', { expression: '(' + workerData.quit + ')({ app: globalThis.app })' })
    Atomics.store(workerData.sent, 0, 1)
    Atomics.notify(workerData.sent, 0)
  })
  parentPort.postMessage('ready')
\`, { eval: true, workerData: { quit, sent } })
worker.once('message', () => {
  db.function('midway', (n) => {
    if (n === 10) {
      worker.postMessage('send')
      Atomics.wait(sent, 0, 0, 10000)
    }
    return n
  })
  db.prepare('SELECT midway(n) AS n FROM t').all()
  setTimeout(() => {
    console.log(JSON.stringify({ outcome }))
    void worker.terminate()
  }, 50)
})
`

const BETTER_SQLITE = createRequire(import.meta.url).resolve('better-sqlite3')

/** What the quit's write found, sent through the inspector mid-statement as `quit`. */
function quitMidStatement(quit: string): string {
  const out = spawnSync(process.execPath, ['-e', CHILD, BETTER_SQLITE, quit], { encoding: 'utf8', timeout: 30_000 })
  const line = out.stdout.trim().split('\n').pop() ?? ''
  if (!line.startsWith('{')) throw new Error(`the child said: ${out.stdout}${out.stderr}`)
  return (JSON.parse(line) as { outcome: string }).outcome
}

describe("the harnesses' quit", () => {
  it("Playwright's close, app.quit() through the inspector, runs inside the statement", () => {
    expect(quitMidStatement('({ app }) => app.quit()')).toBe('This database connection is busy executing a query')
  })

  it('quitApp schedules the quit: its write finds the connection free', () => {
    expect(quitMidStatement(quitInApp.toString())).toBe('saved')
  })
})
