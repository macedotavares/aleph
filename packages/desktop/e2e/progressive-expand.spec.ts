// Cmd+Opt+→ opens the outline a level at a time, past a properties table.
// Plain Cmd+←/→ is the Mac caret gesture and leaves the outline alone.
//
// Filed 2026-09-26: Cmd+→ (as the gesture then was) didn't expand all the way when a properties table
// was open. The table's key cells are rows with placements (the definitions),
// so they counted as the deepest level, and every press "expanded" them.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const ORG = ONE_PROPERTY_ONE_TAG.replace(
  '*** in progress',
  '**** step one\n***** a detail under it\n*** in progress',
)

test('Cmd+Opt+→ reaches a grandchild beside an open properties table', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const detail = page.locator('.block-editor-input', { hasText: /^a detail under it$/ })
    await expect(detail).toHaveCount(0)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    // The first press opens "Write the thing": its properties and "step one".
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(page.locator('.block-properties-item')).toHaveCount(1)
    await expect(page.locator('.block-editor-input', { hasText: /^step one$/ })).toBeVisible()
    // The second opens "step one", whatever the table holds.
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(detail).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('Cmd+←/→ move the caret to the ends of the line and expand nothing', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const title = page.locator('.block-editor-input', { hasText: 'Write the thing' }).first()
    await title.click()
    await page.keyboard.press('Meta+ArrowLeft')
    await page.keyboard.type('A')
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type('Z')
    await expect(title).toHaveText('AWrite the thingZ')
    await expect(page.locator('.block-editor-input', { hasText: /^step one$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
