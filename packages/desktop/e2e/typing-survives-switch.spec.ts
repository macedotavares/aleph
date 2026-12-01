// Text typed and left at once survives the switch (TASKS.md, found
// 2026-09-30 by the backlog autopilot). Leaving a section by the sidebar or
// by Cmd+1/2/3 keeps the focus where it is, so the row never blurs, and the
// outline unmounted before the typing's 300 ms save: the text was gone, from
// the file too.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const org = (ws: Workspace) => workspaceText(ws.dir)

async function typeInNewHomeRow(page: Page, text: string) {
  await gotoSection(page, 'Notebook')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
  await page.keyboard.type(text, { delay: 30 })
}

for (const [how, leave] of [
  ['a sidebar click', (page: Page) => page.locator('.sidebar-item', { hasText: 'Calendar' }).click()],
  ['Cmd+1', (page: Page) => page.keyboard.press('ControlOrMeta+1')],
] as const) {
  test(`a row typed and left by ${how} keeps its text`, async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    try {
      const { page } = ws
      await typeInNewHomeRow(page, 'draft')
      await leave(page)
      await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Calendar')
      await gotoSection(page, 'Notebook')
      await expect(page.locator('.outline-item-row .block-editor-input', { hasText: /^draft$/ })).toHaveCount(1)
      await expect.poll(() => org(ws)).toContain('draft')
    } finally {
      await ws.close()
    }
  })
}

test('a hoisted title typed and left by Cmd+2 keeps its text', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    const row = page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Write the thing$/ }) })
      .first()
    await row.locator('.outline-item-bullet').first().dblclick()
    const title = page.locator('.hoist-title')
    await expect(title).toHaveText('Write the thing')
    await title.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' now', { delay: 30 })
    await page.keyboard.press('ControlOrMeta+2')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Notebook')
    await expect.poll(() => org(ws)).toContain('Write the thing now')
  } finally {
    await ws.close()
  }
})
