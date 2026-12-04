// The phone's snapshot thread when it dies (MC10 of the test audit): started
// again a few times in a session, and past that the snapshot is built on the
// main process; once stopped, it builds nothing. A thread that exits
// answers the build waiting on it with none.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startSnapshotThread } from './snapshot-builds.js'

let root: string
let worker: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-thread-'))
  worker = join(root, 'dying-worker.mjs')
  // A thread that ends as soon as it starts.
  writeFileSync(worker, 'process.exit(7)\n')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

describe('a snapshot thread that dies', () => {
  it('answers each build none, is started again three times, and then builds on the main process', async () => {
    let asked = 0
    const builds = startSnapshotThread({ workerPath: worker, indexPath: join(root, 'index'), folder: root, db: () => (asked++, null) })
    // Four threads start and die: each build waiting on one is answered with none.
    for (let i = 0; i < 4; i++) expect(await builds.build(), `build ${String(i + 1)}`).toBeNull()
    expect(asked).toBe(0)
    // Past the restarts, the main process is asked for the index.
    expect(await builds.build()).toBeNull()
    expect(asked).toBe(1)
    builds.stop()
  })

  it('builds nothing once stopped', async () => {
    let asked = 0
    const builds = startSnapshotThread({ workerPath: worker, indexPath: join(root, 'index'), folder: root, db: () => (asked++, null) })
    builds.stop()
    expect(await builds.build()).toBeNull()
    expect(asked).toBe(0)
  })
})
