// One text face everywhere (design-system D7). Reported 2026-09-25: the `#`
// popup rendered in Instrument Sans while the rest of the app was SF, because
// a portaled popover sits outside `.app-layout`, where a stray override set
// the app's face. This asks Chromium which font it actually drew, which
// computed style can't answer: a family stack names fonts that may not load.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import type { Page } from 'playwright'

async function drawnFont(page: Page, selector: string): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const doc = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  await cdp.detach()
  return fonts.map((f) => f.familyName)
}

test('the outline, the sidebar and a portaled popover draw in the same face', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const row = await drawnFont(page, '.block-editor-input')
    expect(await drawnFont(page, '.sidebar-item-label')).toEqual(row)

    await page.locator('.block-editor-input').first().click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' #')
    await expect(page.locator('.mention-autocomplete-item').first()).toBeVisible()
    expect(await drawnFont(page, '.mention-autocomplete-item')).toEqual(row)
  } finally {
    await ws.close()
  }
})
