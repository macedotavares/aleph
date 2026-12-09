// Collapse all but this branch (backlog #149): the palette's command, no keys
// of its own as Collapse all, folds every row of the page but the caret's
// branch: the rows over the caret's row stay open, and its own rows stay as
// they were. The caret stays where it was.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { editorWithText, rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour
${drawer('co149000-0000-4000-a000-000000000001')}**** Moorings
${drawer('co149000-0000-4000-a000-000000000002')}***** Buoy chains
${drawer('co149000-0000-4000-a000-000000000003')}*** Workshop
${drawer('co149000-0000-4000-a000-000000000004')}**** Sanding
${drawer('co149000-0000-4000-a000-000000000005')}***** Coarse grit
${drawer('co149000-0000-4000-a000-000000000006')}*** Sail loft
${drawer('co149000-0000-4000-a000-000000000007')}**** Stitching
${drawer('co149000-0000-4000-a000-000000000008')}`

async function runAction(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Actions' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(name)
  await expect(palette.locator('.palette-item', { hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toHaveCount(0)
}

test('Collapse all but this branch folds every row but the caret’s, over it and under it, and the caret stays', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Every level open.
    await editorWithText(page, 'Harbour').click()
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    for (const row of ['Buoy chains', 'Coarse grit', 'Stitching']) await expect(rowWithText(page, row)).toBeVisible()

    await editorWithText(page, 'Sanding').click()
    await runAction(page, 'Collapse all but this branch')
    // The other branches fold; the caret's row stays open over its own rows.
    await expect(rowWithText(page, 'Moorings')).toHaveCount(0)
    await expect(rowWithText(page, 'Stitching')).toHaveCount(0)
    await expect(rowWithText(page, 'Sanding')).toBeVisible()
    await expect(rowWithText(page, 'Coarse grit')).toBeVisible()
    await expect(editorWithText(page, 'Sanding')).toBeFocused()
    // The page's top rows all show, folded.
    for (const row of ['Harbour', 'Workshop', 'Sail loft']) await expect(rowWithText(page, row)).toBeVisible()
  } finally {
    await ws.close()
  }
})
