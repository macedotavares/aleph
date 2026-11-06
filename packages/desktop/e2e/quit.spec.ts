// A quit the system asks for ends the process (found 2026-11-06 in EA13d's
// live check, docs/plans/ea13-devices-in-sync.md). Cmd+Q, the Dock's Quit
// and SIGTERM reach the quit from native code; with no phone snapshot due,
// the session's quit settled inside Electron's first quit, which marked the
// second one cancelled: the windows closed and the process stayed. SIGTERM
// takes the same path Cmd+Q does.

import { expect, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('a quit the system asks for, with no snapshot due, ends the process', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const pid = await ws.app.evaluate(() => process.pid)
  try {
    // The open's snapshot written, and none due after it.
    await expect.poll(() => existsSync(join(ws.dir, '.aleph', 'snapshot.json')), { timeout: 60_000 }).toBe(true)
    await ws.page.waitForTimeout(2_000)
    process.kill(pid, 'SIGTERM')
    await expect.poll(() => running(pid), { timeout: 10_000 }).toBe(false)
  } finally {
    if (running(pid)) process.kill(pid, 'SIGKILL')
    await ws.close().catch(() => {})
  }
})
