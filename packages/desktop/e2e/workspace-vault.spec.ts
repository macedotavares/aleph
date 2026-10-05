// The workspace is a folder (V1, docs/plans/workspace-vault.md): a config
// from before the model offers its bare .org file the one-time move, the
// move carries the kept index over, and a relaunch opens the folder as it
// was left.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { gotoSection } from './workspace.js'

const APP = resolve(import.meta.dirname, '../release/mac-arm64/Aleph.app/Contents/MacOS/Aleph')
const BACKGROUND_ENV = { ...process.env, ALEPH_BACKGROUND: '1', ALEPH_VERIFY_ORG_WRITES: '1' } as Record<string, string>

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kept across the move
`

test('a pre-folder workspace is adopted into a folder, index and all', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aleph-vault-'))
  const userData = join(root, 'userdata')
  mkdirSync(userData, { recursive: true })
  // The old world: a bare .org file, named by the old config field.
  const file = join(root, 'notes.org')
  writeFileSync(file, ORG, 'utf8')
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspacePath: file }), 'utf8')

  const launch = () => electron.launch({ executablePath: APP, args: [`--user-data-dir=${userData}`], env: BACKGROUND_ENV })
  let app = await launch()
  try {
    let page = await app.firstWindow()

    // The setup screen offers the move; nothing has been touched yet.
    await page.waitForSelector('.workspace-setup-card', { timeout: 30_000 })
    await expect(page.locator('.workspace-setup-title')).toHaveText('Your workspace becomes a folder')
    expect(readFileSync(file, 'utf8')).toBe(ORG)

    // The move: the file lands in a folder named after it, and the outline opens.
    await page.locator('.workspace-setup-btn', { hasText: 'Move it into a folder' }).click()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    expect(existsSync(file)).toBe(false)
    expect(readFileSync(join(root, 'notes', 'notes.org'), 'utf8')).toContain('Kept across the move')
    await gotoSection(page, 'Home')
    await expect(page.locator('.outline-item-row', { hasText: 'Kept across the move' })).toHaveCount(1)

    // A relaunch opens the folder straight away, on the kept index.
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(page, 'Home')
    await expect(page.locator('.outline-item-row', { hasText: 'Kept across the move' })).toHaveCount(1)
    const cfg = JSON.parse(readFileSync(join(userData, 'config.json'), 'utf8')) as { workspaceDir: string }
    expect(cfg.workspaceDir.endsWith('/notes')).toBe(true)
  } finally {
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})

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
