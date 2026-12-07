// A tag's default tag for children (TASKS.md, Properties & tags, your
// answers of 2026-10-16 and 18): set on the tag's page, it goes on a row
// made under one of the tag's blocks, and not on the rows already there.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-18 Sun 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LAUNCH = 'tk000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Launch :project:
${drawer(LAUNCH)}**** already here
${drawer('tk000000-0000-4000-a000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** project
${drawer('tk000000-0000-4000-a000-0000000000a1')}`

const fileText = (dir: string) => workspaceText(dir)
const childrenRow = (page: Page) => page.locator('.settings-row').filter({ hasText: 'Children' }).first()
const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()

test('Children on a tag’s page: a row made under its block takes the tag, and the rows there keep theirs', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-row', { has: editor(page, 'Launch') }).locator('.block-tag', { hasText: 'project' }).click()
    await expect(page.locator('.hoist-title')).toHaveText(['project'])
    await expect(childrenRow(page).locator('.settings-row-value')).toHaveText('None')
    await childrenRow(page).locator('.settings-row-value').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('task')
    await page.locator('.picker-popover .picker-item', { hasText: 'Create task' }).click()
    await expect(childrenRow(page).locator('.settings-row-value .block-tag-name')).toHaveText(['task'])
    await expect.poll(() => fileText(ws.dir)).toMatch(/\*\*\* project\n:PROPERTIES:\n(?::[A-Z_]+: [^\n]+\n)*:CHILDREN: task\n:END:\n/u)

    await gotoSection(page, 'Notebook')
    while (await page.locator('.hoist-title').count() > 0) {
      await page.keyboard.press('ControlOrMeta+Shift+.')
      await page.waitForTimeout(150)
    }
    await page.locator('.outline-item-row', { has: editor(page, 'Launch') }).locator('.outline-item-bullet').first().click()
    const here = editor(page, 'already here')
    await expect(here).toBeVisible()
    const box = present(await here.boundingBox())
    await here.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await page.keyboard.press('Enter')
    await page.keyboard.type('next step')
    // Tagged, it files in the Library as any tagged node does, a link to it
    // under Launch; the row already there keeps no tag.
    await expect.poll(() => fileText(ws.dir)).toMatch(/\*\*\* next step +:task:\n/u)
    expect(fileText(ws.dir)).toMatch(/\*\*\*\* already here\n(?::[A-Z]+:[^\n]*\n)*\*\*\*\* \[\[id:[^\]]+\]\[next step\]\]\n/u)
    await expect(page.locator('.outline-item-row', { has: editor(page, 'next step') }).locator('.block-tag', { hasText: 'task' })).toBeVisible()
  } finally {
    await ws.close()
  }
})
