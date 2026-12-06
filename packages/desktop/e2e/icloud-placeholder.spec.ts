// A file iCloud keeps online only keeps its nodes (macedotavares/aleph-backlog#1363, docs/plans/icloud-placeholders.md):
// on macOS 13, iCloud removes a file it keeps online only and writes a small hidden `.<name>.icloud` in its place. The
// page in it stays on screen, the window says so once the file has stayed away a minute, and nothing more is said once
// the file is back.
//
// The placeholder is written here as iCloud writes it: the placeholder first, then the file removed. The app's request
// to iCloud is real, and refused, since the folder lies outside iCloud. No permission is needed, so it runs everywhere.

import { existsSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { expect, test } from '@playwright/test'
import { fileHolding, gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PAGE = 'ic000000-0000-4000-a000-000000000001'
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** A page of October\n${drawer(PAGE)}`

test('a month iCloud keeps online only keeps its page, says so after a minute, and reads again once it is back', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  const lines: string[] = []
  ws.app.on('console', (msg) => lines.push(msg.text()))
  const file = fileHolding(ws.dir, PAGE)
  const name = relative(ws.dir, file)
  const placeholder = join(dirname(file), `.${basename(file)}.icloud`)
  const row = page.locator('.app-main').getByText('A page of October')
  const toast = page.locator('.toast.toast--failed')
  const bytes = readFileSync(file)
  const { atime, mtime } = statSync(file)
  /** iCloud's download: the file's own bytes and times back, then the placeholder removed. */
  const bringBack = () => {
    writeFileSync(file, bytes)
    utimesSync(file, atime, mtime)
    rmSync(placeholder)
  }
  try {
    await gotoSection(page, 'Library')
    await expect(row).toBeVisible()
    // Evicted as iCloud does it.
    writeFileSync(placeholder, 'bplist00 iCloud placeholder (test)')
    rmSync(file)
    await expect.poll(() => lines.some((line) => line.includes('could not be read (CLOUD_ONLY)')), { timeout: 15_000 }).toBe(true)
    await page.waitForTimeout(10_000)
    await expect(row).toBeVisible()
    await expect(toast).toHaveCount(0)
    // Still away after a minute: the window says so.
    await expect(toast).toContainText(name, { timeout: 100_000 })
    bringBack()
    await expect.poll(() => lines.some((line) => line.includes('reads again')), { timeout: 60_000 }).toBe(true)
    await expect(row).toBeVisible()
  } finally {
    if (existsSync(placeholder)) bringBack()
    await ws.close()
  }
})
