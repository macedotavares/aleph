// The mention picker must offer identities, never renderings of them.
//
// `ACME.org` grew five blocks that pointed at renderings instead of at
// identities — a wrapper of a wrapper, two self-links, and a two-block cycle
// with no canonical at either end, all four of them labelled with a name the
// user had @-mentioned. They all came through this one surface: FTS matches a
// wrapper's content, a wrapper's content carries the canonical's label
// verbatim, and `SuggestionRow` renders both as the same plain text.
//
// The unit tests in electron/main/services/canonical.test.ts pin the guard.
// This pins the thing the user sees: one row per name, and a link that lands
// in the org file naming the block rather than a rendering of it.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CANONICAL_AND_WRAPPER, CLONE_IDS, gotoSection, launchWith } from './workspace.js'

test.describe('mentioning a block that has a wrapper', () => {
  test('the picker lists the name once, and Enter links the block itself', async () => {
    const ws = await launchWith(CANONICAL_AND_WRAPPER)
    try {
      const { page } = ws
      await gotoSection(page, 'Library')
      await page.waitForTimeout(500)

      // The meeting row sits right above the wrapper of `lara`, which is
      // exactly where a user reaches for the name and gets offered both.
      // Addressed by position: the row's own text is about to change, so a
      // text filter would go stale halfway through the test.
      const meeting = page.locator('.block-editor-input').nth(1)
      await expect(meeting).toHaveText('Reunião')
      await meeting.click()
      await page.keyboard.press('End')
      await page.keyboard.type(' @lara')
      await page.waitForTimeout(900)

      const popup = page.locator('.mention-autocomplete').first()
      await expect(popup).toBeVisible()
      // Two blocks carry the word "lara". Only one of them is a block you can
      // mean — the other is a rendering of it.
      await expect(popup.locator('.suggestion-row')).toHaveCount(1)

      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(900)
      await expect(meeting.locator('.inline-link')).toHaveAttribute(
        'data-link-id',
        CLONE_IDS.LARA,
      )

      // The org file is the source of truth, so ask it rather than the index.
      await page.locator('.hoist-title, .section-title').first().click()
      await page.waitForTimeout(1200)
      const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
      expect(org).toContain(`Reunião [[id:${CLONE_IDS.LARA}][lara]]`)
      expect(org).not.toContain(`[[id:${CLONE_IDS.WRAPPER}]`)
    } finally {
      await ws.close()
    }
  })
})
