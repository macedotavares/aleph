// A node's history in the packaged app (H2, docs/plans/history.md): History
// on a row's menu shows its page as it was, under a bar; the version marks
// what it changed and puts back what it removed, struck through; the past
// page takes no edits; Restore brings the page back inside itself, one undo
// step.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const PROJECT = 'h2000000-0000-4000-a000-000000000001'
const KICKOFF = 'h2000000-0000-4000-a000-000000000002'
const BUDGET = 'h2000000-0000-4000-a000-000000000003'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** Kickoff
${drawer(KICKOFF)}**** Budget
${drawer(BUDGET)}`

const org = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
const row = (page: Page, text: string) => page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }) }).first()

async function openProject(page: Page): Promise<void> {
  await gotoSection(page, 'Home')
  await row(page, 'Project').locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.hoist-title')).toContainText('Project')
}

test('a page as it was, read-only, and Restore inside it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    // Edit, then quit: the quit commits the version.
    await openProject(page)
    await row(page, 'Budget').locator('.block-editor-input').click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type(' for Q4')
    await row(page, 'Kickoff').locator('.block-editor-input').click()
    await page.keyboard.press('Meta+Shift+Backspace')
    await expect(row(page, 'Kickoff')).toHaveCount(0)
    await page.waitForTimeout(1_500)
    page = await ws.relaunch()

    await gotoSection(page, 'Home')
    await row(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
    await expect(page.locator('.history-bar')).toBeVisible()
    await expect(page.locator('.hoist-title')).toContainText('Project')

    // The newest version: Budget changed, Kickoff removed and put back struck through.
    await expect(row(page, 'Budget for Q4')).toHaveClass(/is-history-changed/)
    await expect(row(page, 'Kickoff')).toHaveClass(/is-history-removed/)

    // Older: the page before the edits.
    await page.locator('.history-bar .btn', { hasText: 'Older' }).click()
    await expect(row(page, 'Budget')).toBeVisible()
    await expect(row(page, 'Kickoff')).not.toHaveClass(/is-history-removed/)

    // Read-only: typing and Enter change nothing.
    const before = org(ws)
    await row(page, 'Budget').locator('.block-editor-input').click()
    await page.keyboard.type('zz')
    await page.keyboard.press('Enter')
    await expect(row(page, 'Budget')).toBeVisible()
    await page.waitForTimeout(1_500)
    expect(org(ws)).toBe(before)

    // The list holds every version, by day.
    await page.locator('.history-bar-when').click()
    await expect(page.locator('.history-menu .app-menu-label').first()).toHaveText('Today')
    await page.keyboard.press('Escape')

    // Restore: today's page takes the version back, and the bar goes.
    await page.locator('.history-bar .btn', { hasText: 'Restore' }).click()
    await expect(page.locator('.history-bar')).toHaveCount(0)
    await expect(row(page, 'Budget')).toBeVisible()
    await expect(row(page, 'Kickoff')).toBeVisible()
    await expect.poll(() => org(ws), { timeout: 10_000 }).toContain(`**** Budget\n:PROPERTIES:\n:ID: ${BUDGET}`)
    expect(org(ws)).toContain(`:ID: ${KICKOFF}`)

    // One undo step takes it all back.
    await page.keyboard.press('Meta+z')
    await expect(row(page, 'Budget for Q4')).toBeVisible()
    await expect(row(page, 'Kickoff')).toHaveCount(0)
    await expect.poll(() => org(ws), { timeout: 10_000 }).toContain('Budget for Q4')
  } finally {
    await ws.close()
  }
})

// A row left is a version (your answer, 2026-10-18): two rows edited one
// after the other are two versions, there as soon as History opens, with no
// quit and no thirty seconds of quiet.
test('each row left is a version of its own, there when History opens', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openProject(page)
    await row(page, 'Budget').locator('.block-editor-input').click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type(' for Q4')
    // Leaving Budget for Kickoff cuts Budget's version at the save after it.
    await row(page, 'Kickoff').locator('.block-editor-input').click()
    await page.waitForTimeout(1_500)
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type(' call')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(1_500)

    // History from the title's menu, on the page still open.
    await page.locator('.hoist-title').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
    await expect(page.locator('.history-bar')).toBeVisible()
    // The newest version changed Kickoff alone; the one before it, Budget.
    await expect(row(page, 'Kickoff call')).toHaveClass(/is-history-changed/)
    await expect(row(page, 'Budget for Q4')).not.toHaveClass(/is-history-changed/)
    await page.locator('.history-bar .btn', { hasText: 'Older' }).click()
    await expect(row(page, 'Kickoff')).toBeVisible()
    await expect(row(page, 'Budget for Q4')).toHaveClass(/is-history-changed/)
  } finally {
    await ws.close()
  }
})
