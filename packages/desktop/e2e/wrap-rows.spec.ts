// Put under a new row (backlog #143) and Unwrap (backlog #150), from a row's
// menu: a row, or a selection of one list's rows, goes under a new row made
// in its place, the caret in it; a row's own rows go into its place and the
// row is deleted. Each is one undo step.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { rowWithText } from './rows.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Seeds to order
${drawer('cf143000-0000-4000-a000-000000000001')}*** Beans
${drawer('cf143000-0000-4000-a000-000000000002')}*** Peas
${drawer('cf143000-0000-4000-a000-000000000003')}*** Watering
${drawer('cf143000-0000-4000-a000-000000000004')}**** Mornings
${drawer('cf143000-0000-4000-a000-000000000005')}**** Evenings
${drawer('cf143000-0000-4000-a000-000000000006')}*** Compost
${drawer('cf143000-0000-4000-a000-000000000007')}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const item = (page: Page, label: string) => page.locator('.block-context-menu-item', { hasText: label })

test('a selection goes under a new row in its place, the caret in it, and one undo puts it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Beans').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Peas').click({ modifiers: ['ControlOrMeta'] })
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
    await rowWithText(page, 'Beans').click({ button: 'right' })
    await item(page, 'Put 2 blocks under a new row').click()
    // The new row holds the caret: what is typed names it.
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')
    await page.keyboard.type('Sowing')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Seeds to order\n\*\*\* Sowing\n\*\*\*\* Beans\n\*\*\*\* Peas\n\*\*\* Watering/)
    await expect(rowWithText(page, 'Beans')).toBeVisible()

    // The typing is a step of its own; the next undo takes the new row away and puts both back.
    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Seeds to order\n\*\*\* Beans\n\*\*\* Peas\n\*\*\* Watering/)
    expect(org(ws.dir)).not.toContain('Sowing')
  } finally {
    await ws.close()
  }
})

test('one row goes under a new row; a row with rows unwraps into its place, and undo brings it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Compost').click({ button: 'right' })
    // A row with no rows of its own has nothing to unwrap.
    await expect(item(page, 'Unwrap')).toHaveCount(0)
    await item(page, 'Put under a new row').click()
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\*\* Evenings\n\*\*\* \n\*\*\*\* Compost\n/)

    await rowWithText(page, 'Watering').click({ button: 'right' })
    await item(page, 'Unwrap').click()
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Peas\n\*\*\* Mornings\n\*\*\* Evenings\n\*\*\* \n\*\*\*\* Compost/)
    await expect(rowWithText(page, 'Watering')).toHaveCount(0)

    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Peas\n\*\*\* Watering\n\*\*\*\* Mornings\n\*\*\*\* Evenings\n/)
  } finally {
    await ws.close()
  }
})
