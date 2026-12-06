// A file Aleph can't read says so (macedotavares/aleph-backlog#1362, docs/plans/unread-toast.md): the
// window shows a failure toast the first time a file fails, names it, and says nothing more of it for the
// session, however often it is tried again, and when it fails again after it was read in between.
//
// The failure is a mode of 0 on a Library month, with its time moved after the chmod so the watch and the
// poll both see a recorded file whose time changed and whose read fails. Root reads through the mode.

import { chmodSync, existsSync, utimesSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, test } from '@playwright/test'
import { fileHolding, gotoSection, launchWith } from './workspace.js'

// Root reads through a mode of 0 (the cloud runs as root), and Windows has no such mode: the test is not defined
// there. The ratchet counts a skipped test, so none is written.
const canRefuseReads = process.getuid?.() !== 0 && process.platform !== 'win32'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PAGE = 'ut000000-0000-4000-a000-000000000001'
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** A page of October\n${drawer(PAGE)}`

if (canRefuseReads)
  test('a file Aleph can’t read says so once, and says nothing when it fails again after it was read in between', async () => {
    test.setTimeout(180_000)
    const ws = await launchWith(ORG)
    const { page } = ws
    const lines: string[] = []
    ws.app.on('console', (msg) => lines.push(msg.text()))
    const file = fileHolding(ws.dir, PAGE)
    const name = relative(ws.dir, file)
    const seed = () => {
      chmodSync(file, 0)
      utimesSync(file, new Date(), new Date(Date.now() + 5000))
    }
    const toast = page.locator('.toast.toast--failed')
    try {
      await gotoSection(page, 'Notebook')
      seed()
      await expect(toast).toContainText(name, { timeout: 10_000 })
      // It leaves, and a retry that fails meanwhile says nothing.
      await expect(toast).toHaveCount(0, { timeout: 15_000 })
      await page.waitForTimeout(15_000)
      await expect(toast).toHaveCount(0)
      // Read in between, then failing again: still nothing.
      chmodSync(file, 0o644)
      await expect.poll(() => lines.some((line) => line.includes('reads again')), { timeout: 60_000 }).toBe(true)
      seed()
      await expect.poll(() => lines.filter((line) => line.includes('could not be read')).length, { timeout: 20_000 }).toBeGreaterThan(1)
      await page.waitForTimeout(3000)
      await expect(toast).toHaveCount(0)
    } finally {
      if (existsSync(file)) chmodSync(file, 0o644)
      await ws.close()
    }
  })
