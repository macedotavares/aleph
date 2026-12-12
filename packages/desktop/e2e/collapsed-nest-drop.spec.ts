// A row dragged onto a collapsed row that holds children nests as that row's
// last child, as onto a childless row (backlog #1572): the line stands one
// indent right of the collapsed row, the row stays collapsed, and one undo
// takes the drop back.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { rowWithText } from './rows.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ferry times
${drawer('cf157200-0000-4000-a000-000000000001')}*** Packing list
${drawer('cf157200-0000-4000-a000-000000000002')}**** Rain jacket
${drawer('cf157200-0000-4000-a000-000000000003')}**** Walking boots
${drawer('cf157200-0000-4000-a000-000000000004')}*** Tide tables
${drawer('cf157200-0000-4000-a000-000000000005')}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const bulletOf = (page: Page, title: string) => rowWithText(page, title).locator('.outline-item-bullet').first()

/** Press on Ferry times' bullet and move to one indent right of Packing list's bullet, in its lower half. */
async function dragToNestLine(page: Page): Promise<void> {
  const from = present(await bulletOf(page, 'Ferry times').boundingBox())
  const to = present(await bulletOf(page, 'Packing list').boundingBox())
  const row = present(await rowWithText(page, 'Packing list').boundingBox())
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2 + 24, row.y + row.height * 0.75, { steps: 12 })
}

test('a row dropped one indent right of a collapsed row lands as its last child, the row stays collapsed, and undo takes it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(rowWithText(page, 'Rain jacket')).toHaveCount(0)
    await expect(bulletOf(page, 'Packing list')).toHaveAttribute('data-collapsed', /.*/)
    const before = org(ws.dir)

    await dragToNestLine(page)
    // The line shows, valid, as it does over any row; no box wraps the row.
    await expect(page.locator('.outliner-dnd-indicator:not(.is-invalid)')).toHaveCount(1)
    await expect(page.locator('.outliner-dnd-drop-on')).toHaveCount(0)
    await page.mouse.up()

    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Packing list\n\*\*\*\* Rain jacket\n\*\*\*\* Walking boots\n\*\*\*\* Ferry times\n\*\*\* Tide tables/)
    // Still collapsed: its children stay out of sight, and Ferry times left the list.
    await expect(bulletOf(page, 'Packing list')).toHaveAttribute('data-collapsed', /.*/)
    await expect(rowWithText(page, 'Ferry times')).toHaveCount(0)
    await expect(rowWithText(page, 'Rain jacket')).toHaveCount(0)

    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toBe(before)
    await expect(rowWithText(page, 'Ferry times')).toBeVisible()
  } finally {
    await ws.close()
  }
})
