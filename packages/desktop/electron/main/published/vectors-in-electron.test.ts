// The published format's vectors inside Electron's own runtime (the N4 plan's
// step 17). The app signs what it publishes with that runtime's `node:crypto`,
// while the other tests of the vectors run under the machine's Node.

import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

const DESKTOP = resolve(import.meta.dirname, '../../..')

// Under plain Node the `electron` package answers the path of its binary.
const electron = createRequire(import.meta.url)('electron') as string

it('holds every vector of the published format under Electron', async () => {
  const { stdout } = await promisify(execFile)(electron, ['--import', 'tsx', 'test-support/vectors-in-electron.ts'], {
    cwd: DESKTOP,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 25_000,
  })
  const ran = JSON.parse(stdout) as { electron?: string; node: string; cases: number; problems: string[] }
  process.stdout.write(`Electron ${String(ran.electron)} (Node ${ran.node}): ${ran.cases} vectors\n`)

  expect(ran.electron).toMatch(/^\d+\.\d+\.\d+/)
  // 100 cases of signed blocks and 26 of the instance's documents, before the row's five further parts added theirs.
  expect(ran.cases).toBeGreaterThanOrEqual(126)
  expect(ran.problems).toEqual([])
}, 30_000)
