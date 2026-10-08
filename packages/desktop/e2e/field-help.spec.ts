// A property definition's note is help text in an empty value cell, the way
// Tana shows a field's description.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

// `status` gets a note (body lines under its drawer), and "Call mum",
// tagged #task, has no status yet: the load seeds the empty slot.
const ORG = ONE_PROPERTY_ONE_TAG
  .replace(':TYPE: text\n:MULTI: false\n:END:\n*** notes', ':TYPE: text\n:MULTI: false\n:END:\nWhere the task stands: open, doing or done.\nA second line.\n*** notes')
  .replace('*** in progress', '*** Call mum  :task:\n*** in progress')

test('an empty cell shows its property’s note; a filled one does not', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const rowOf = (title: string) => page.locator('.outline-item', {
      has: page.locator(':scope > .outline-item-row', { hasText: title }),
    }).first()
    const empty = rowOf('Call mum')
    await empty.locator('.outline-item-bullet').first().click()
    // The empty optional field waits in the tray until its chip opens it.
    await empty.locator('.property-tray .dashed-add-button', { hasText: '+ Status' }).click()
    await expect(empty.locator('.outline-item-add-placeholder')).toHaveText('Where the task stands: open, doing or done.')

    const filled = rowOf('Write the thing')
    await filled.locator('.outline-item-bullet').first().click()
    await expect(filled.locator('.block-properties-item')).toBeVisible()
    await expect(filled.locator('.outline-item-add-placeholder')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
