// The workspace is a folder (V1, docs/plans/workspace-vault.md) holding one
// root .org file; a folder that grew a second one stops at setup.

import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const APP = resolve(import.meta.dirname, '../release/mac-arm64/Aleph.app/Contents/MacOS/Aleph')
const BACKGROUND_ENV = { ...process.env, ALEPH_BACKGROUND: '1', ALEPH_VERIFY_ORG_WRITES: '1' } as Record<string, string>

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kept across the move
`

test('a folder that grew a second root .org stops at setup, naming the model', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aleph-vault-'))
  const userData = join(root, 'userdata')
  mkdirSync(userData, { recursive: true })
  const dir = join(root, 'Notes')
  mkdirSync(dir)
  writeFileSync(join(dir, 'Notes.org'), ORG, 'utf8')
  writeFileSync(join(dir, 'stray.org'), '* Stray\n', 'utf8')
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }), 'utf8')

  const app = await electron.launch({ executablePath: APP, args: [`--user-data-dir=${userData}`], env: BACKGROUND_ENV })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('.workspace-setup-card', { timeout: 30_000 })
    await expect(page.locator('.workspace-setup-title')).toHaveText('Several .org files in one workspace')
    // Both files are exactly as they were.
    expect(readFileSync(join(dir, 'Notes.org'), 'utf8')).toBe(ORG)
    expect(readFileSync(join(dir, 'stray.org'), 'utf8')).toBe('* Stray\n')
  } finally {
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})
