// A click on a program's chip shows it in the file manager and never opens it
// (security findings S3): a .command file in assets/ would run in Terminal.
import { expect, test } from '@playwright/test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

test('a click on a .command chip runs nothing', async () => {
  const marks = mkdtempSync(join(tmpdir(), 'aleph-e2e-marker-'))
  const marker = join(marks, 'ran')
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a script [[file:assets/run.command][run.command]]
${drawer('op000000-0000-4000-a000-0000000000f1')}`)
  const { page } = ws
  try {
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    const script = join(ws.dir, 'assets', 'run.command')
    writeFileSync(script, `#!/bin/sh\ntouch '${marker}'\n`)
    chmodSync(script, 0o755)
    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(page, 'Notebook')
    await page.locator('.file-chip').click()
    await page.waitForTimeout(4_000)
    expect(existsSync(marker)).toBe(false)
  } finally {
    await ws.close()
    rmSync(marks, { recursive: true, force: true })
  }
})
