// The workspace is a folder (V1, docs/plans/workspace-vault.md) holding its
// org files, `home.org` and the files the layout names beside it (EA12a,
// docs/plans/ea12-the-folder-of-org-files.md); a file the layout doesn't
// name is left out of the load, and as it was.

import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright'
import { APP, HIDDEN_WINDOW, writeWorkspaceText } from './workspace.js'

const BACKGROUND_ENV = { ...process.env, ALEPH_BACKGROUND: HIDDEN_WINDOW, ALEPH_VERIFY_ORG_WRITES: '1', ALEPH_SAVE_POOL_BYTES: '0' } as Record<string, string>

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kept across the move
`

test('a file the layout doesn’t name is left out of the load, and as it was', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aleph-vault-'))
  const userData = join(root, 'userdata')
  mkdirSync(userData, { recursive: true })
  const dir = join(root, 'Notes')
  mkdirSync(dir)
  writeWorkspaceText(dir, ORG)
  // iCloud's copy of a file two Macs changed at once.
  writeFileSync(join(dir, 'home 2.org'), '* A conflict copy\n', 'utf8')
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }), 'utf8')

  const app = await electron.launch({ executablePath: APP, args: [`--user-data-dir=${userData}`], env: BACKGROUND_ENV })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await page.locator('.sidebar-item-label', { hasText: 'Home' }).first().click()
    await expect(page.locator('.block-editor-input', { hasText: /^Kept across the move$/ })).toBeVisible()
    await expect(page.locator('.block-editor-input', { hasText: /^A conflict copy$/ })).toHaveCount(0)
    expect(readFileSync(join(dir, 'home 2.org'), 'utf8')).toBe('* A conflict copy\n')
  } finally {
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})
