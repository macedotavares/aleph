// Split view (W3, docs/plans/tabs-and-windows.md): "Open to the side" and a
// Shift+click on a pill open a side pane on the right, a view of its own
// with Back and Forward; inside it, a bullet walks the pane and Cmd+[ steps
// back there; the page on the left stays where it was; × closes the pane. A
// row dragged from the page into the pane lands there, and only the pane
// under the pointer draws the drop line.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECT = 'w3000000-0000-4000-a000-000000000001'
const STEP = 'w3000000-0000-4000-a000-000000000002'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** A step
${drawer(STEP)}***** A detail
${drawer('w3000000-0000-4000-a000-000000000003')}*** Notes on [[id:${PROJECT}][Project]]
${drawer('w3000000-0000-4000-a000-000000000004')}`

const side = (page: Page) => page.locator('.side-pane')
const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const text = (scope: ReturnType<Page['locator']>, s: string) =>
  scope.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()

test('a row opens to the side; the pane walks on its own; × closes it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await expect(side(page)).toHaveCount(0)

    await text(main(page), 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(side(page)).toBeVisible()
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')
    await expect(text(side(page), 'A step')).toBeVisible()
    // The page stays where it was, beside it.
    await expect(text(main(page), 'Project')).toBeVisible()
    await expect(page.locator('.sidebar-item--active')).toContainText('Home')

    // A bullet in the pane walks the pane.
    await side(page)
      .locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^A step$/ }) })
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    await expect(side(page).locator('.side-pane-title')).toHaveText('A step')
    await expect(text(side(page), 'A detail')).toBeVisible()
    await expect(main(page).locator('.hoist-title')).toHaveCount(0)

    // Cmd+[ with the caret in the pane steps back there.
    await text(side(page), 'A detail').click()
    await page.keyboard.press('Meta+[')
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')
    await expect(page.locator('.sidebar-item--active')).toContainText('Home')
    await side(page).getByLabel('Forward in the side pane').click()
    await expect(side(page).locator('.side-pane-title')).toHaveText('A step')

    await side(page).getByLabel('Close the side pane').click()
    await expect(side(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a Shift+click on a pill opens it to the side, and an edit there shows on the left', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await main(page).locator(`.inline-link[data-link-id="${PROJECT}"]`).first().click({ modifiers: ['Shift'] })
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')

    await text(side(page), 'A step').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' today')
    await page.waitForTimeout(500)
    // Opened in the page, the row has the pane's edit.
    await main(page).locator(`.inline-link[data-link-id="${PROJECT}"]`).first().click()
    await expect(text(main(page), 'A step today')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a row dragged from the page into the pane lands there, and only the pane under the pointer takes part', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await text(main(page), 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(text(side(page), 'A step')).toBeVisible()

    const notes = main(page).locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Notes on/ }) }).first()
    const bullet = (await notes.locator('.outline-item-bullet').first().boundingBox())!
    const projectRow = (await main(page).locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Project$/ }) }).first().boundingBox())!
    const stepRow = side(page).locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^A step$/ }) }).first()
    const stepBullet = (await stepRow.locator('.outline-item-bullet').first().boundingBox())!

    // The overlays draw on the body, so the panes are told apart by where
    // the line is; one line in the window is the point.
    const sideLeft = (await side(page).boundingBox())!.x
    const line = page.locator('.outliner-dnd-indicator')
    await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
    await page.mouse.down()
    // Over the page: its line alone.
    await page.mouse.move(bullet.x + bullet.width / 2, projectRow.y + 3, { steps: 8 })
    await expect(line).toHaveCount(1)
    await expect.poll(async () => (await line.boundingBox())!.x).toBeLessThan(sideLeft)
    // Over the pane, at A step's depth: the pane's line alone, one ghost.
    await page.mouse.move(stepBullet.x + bullet.width / 2, stepBullet.y + 3, { steps: 12 })
    await expect(line).toHaveCount(1)
    await expect.poll(async () => (await line.boundingBox())!.x).toBeGreaterThanOrEqual(sideLeft)
    await expect(page.locator('.outliner-dnd-ghost')).toHaveCount(1)
    await page.mouse.up()

    // The row is Project's first child now, in the file and in the pane; once.
    await expect.poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')).toMatch(
      /\*\*\* Project\n(?:.*\n)*?\*\*\*\* Notes on \[\[id:[^\]]+\]\[Project\]\]\n(?:.*\n)*?\*\*\*\* A step\n/,
    )
    expect(readFileSync(join(ws.dir, 'workspace.org'), 'utf8').match(/Notes on \[\[id:/g)).toHaveLength(1)
    await expect(side(page).locator('.block-editor-input', { hasText: /^Notes on/ }).first()).toBeVisible()
  } finally {
    await ws.close()
  }
})
