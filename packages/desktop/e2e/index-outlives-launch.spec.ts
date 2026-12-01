// P1, the index outlives the launch (docs/plans/p1-index-outlives-launch.md):
// a relaunch opens the index it kept, an edit made to the file outside Aleph
// shows after the next launch, and a switch to another workspace and back
// happens in the window, with no relaunch.

import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, writeWorkspaceText, quitApp } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('ac000000-0000-4000-a000-000000000001')}`
const OTHER = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Only in the other workspace
${drawer('ac000000-0000-4000-a000-000000000002')}`

/** Home's file, where its rows are level-1 headings (EA12a). */
const orgPath = (ws: Workspace) => join(ws.dir, 'home.org')
const rowText = (page: Page, text: string) =>
  page.locator('.outline-item-row .block-editor-input', { hasText: new RegExp(`^${text}$`) })

async function typeInNewHomeRow(page: Page, text: string) {
  await gotoSection(page, 'Notebook')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
  await page.keyboard.type(text, { delay: 30 })
  await page.keyboard.press('Escape')
}

test('a relaunch opens the kept index, and takes an outside edit by heading', async () => {
  const ws = await launchWith(ORG)
  try {
    await typeInNewHomeRow(ws.page, 'typed before the relaunch')
    await expect.poll(() => readFileSync(orgPath(ws), 'utf8')).toContain('typed before the relaunch')

    const page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await expect(rowText(page, 'typed before the relaunch')).toHaveCount(1)
    expect(ws.lastOpen()).toBe('kept')

    // Emacs, or a git pull, while Aleph is closed.
    await quitApp(ws.app)
    writeFileSync(orgPath(ws), readFileSync(orgPath(ws), 'utf8').replace('* Alpha', '* Alpha, edited in Emacs'))
    const again = await ws.relaunch()
    await gotoSection(again, 'Notebook')
    await expect(rowText(again, 'Alpha, edited in Emacs')).toHaveCount(1)
    // By heading, from what the kept index holds (EA11).
    expect(ws.lastOpen()).toBe('reloaded')
  } finally {
    await ws.close()
  }
})

test('switching to another workspace and back happens in the window', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    // The second workspace is a folder of its own, inside the first, which
    // its load leaves out.
    const other = join(ws.dir, 'other')
    mkdirSync(other)
    writeWorkspaceText(other, OTHER)
    const configPath = join(ws.dir, 'userdata', 'config.json')
    const config = JSON.parse(readFileSync(configPath, 'utf8'))
    writeFileSync(configPath, JSON.stringify({ ...config, recentWorkspaces: [config.workspaceDir, other] }), 'utf8')
    const pid = await app.evaluate(() => process.pid)

    await typeInNewHomeRow(page, 'left in the first workspace')
    const switchTo = async (name: string) => {
      await page.locator('.sidebar-workspace-trigger').click()
      // By the name element: the other row's displayDir holds this
      // workspace's folder name, so a whole-row match would hit it too.
      await page
        .locator('.recent-workspace')
        .filter({ has: page.locator('.recent-workspace-name', { hasText: name }) })
        .first()
        .click()
      await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
      await gotoSection(page, 'Notebook')
    }

    await switchTo('other')
    await expect(rowText(page, 'Only in the other workspace')).toHaveCount(1)
    await expect(rowText(page, 'Alpha')).toHaveCount(0)
    // What was typed before the switch reached the first workspace's file.
    expect(readFileSync(orgPath(ws), 'utf8')).toContain('left in the first workspace')

    // The first workspace's name is its folder's: the temp dir's basename.
    await switchTo(basename(ws.dir))
    await expect(rowText(page, 'left in the first workspace')).toHaveCount(1)
    await expect(rowText(page, 'Only in the other workspace')).toHaveCount(0)
    expect(await app.evaluate(() => process.pid)).toBe(pid)
  } finally {
    await ws.close()
  }
})
