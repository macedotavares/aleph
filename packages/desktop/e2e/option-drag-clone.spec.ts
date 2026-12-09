// Option-drag (backlog #142): a row dragged with Option held at the drop
// places the node again where it drops, as the Finder copies, and the row
// stays where it was. The cursor shows a copy while Option is held, and one
// undo takes the clone away.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { rowWithText } from './rows.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const FERRY = 'cf142000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ferry times
${drawer(FERRY)}*** Packing list
${drawer('cf142000-0000-4000-a000-000000000002')}**** Rain jacket
${drawer('cf142000-0000-4000-a000-000000000003')}*** Tide tables
${drawer('cf142000-0000-4000-a000-000000000004')}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
/** Every row showing the node, its clones' pills included. */
const ferryRows = (page: Page) =>
  page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input, .clone-pill', { hasText: /^Ferry times\u200b?$/ }) })
const bulletBox = async (page: Page, title: string) => present(await rowWithText(page, title).locator('.outline-item-bullet').first().boundingBox())

test('Option held at the drop places a clone there and leaves the row; undo takes the clone away', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Packing list').locator('.outline-item-bullet').first().click()
    await expect(rowWithText(page, 'Rain jacket')).toBeVisible()

    // Ferry times, by its bullet, to just under Rain jacket, at its depth.
    const from = await bulletBox(page, 'Ferry times')
    const to = await bulletBox(page, 'Rain jacket')
    const jacket = present(await rowWithText(page, 'Rain jacket').boundingBox())
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.keyboard.down('Alt')
    await page.mouse.move(to.x + to.width / 2, jacket.y + jacket.height - 3, { steps: 12 })
    await expect(page.locator('body.outliner-dnd-copy')).toHaveCount(1)
    // The row keeps its ink while it stays.
    await expect(rowWithText(page, 'Ferry times')).toHaveCSS('opacity', '1')
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await expect(page.locator('body.outliner-dnd-copy')).toHaveCount(0)

    // The node's own link line under Packing list, after Rain jacket; the row where it was.
    await expect.poll(() => org(ws.dir)).toMatch(new RegExp(`\\*\\*\\*\\* Rain jacket\\n\\*\\*\\*\\* \\[\\[id:${FERRY}\\]`))
    // Still first at Home: a node with two places is written in full in the Library (spec §7.2), and links from both.
    expect(org(ws.dir)).toMatch(new RegExp(`\\*\\* Home\\n\\*\\*\\* \\[\\[id:${FERRY}\\]\\[Ferry times\\]\\]\\n\\*\\*\\* Packing list\\n`))
    expect(org(ws.dir)).toMatch(/\*\* Library\n\*\*\* Ferry times\n/)
    await expect(ferryRows(page)).toHaveCount(2)

    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).not.toContain(`[[id:${FERRY}]`)
    await expect(ferryRows(page)).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
