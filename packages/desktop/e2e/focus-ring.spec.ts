// The outline's own rows never wear the app's focus ring.
//
// The ring says where focus went on a CONTROL, which has nothing else to say
// it with. A row says it with a caret, and a box drawn around the line being
// typed reads as an error state. `global.css` excused `[contenteditable]`
// when that landed, which missed the one row that has a caret without being
// editable: a clone-only row renders as `PillWidget`, a focusable div with a
// caret drawn at its slot. Arrowing onto one boxed it.
//
// Pointer focus never sets `:focus-visible`, so the ring only ever appeared
// on arrival by keyboard — which is why this test navigates with one.

import { expect, test } from '@playwright/test'
import { CLONE_ROW, gotoSection, launchWith } from './workspace.js'

test.describe('a clone-only row', () => {
  test('carries its caret and no focus ring when arrowed onto', async () => {
    const ws = await launchWith(CLONE_ROW)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await page.waitForTimeout(700)

      // `António` is placed twice, so its row is a pill.
      const pill = page.locator('.pill-widget').first()
      await expect(pill).toHaveCount(1)

      // Arrive by keyboard from the row below.
      await page.locator('.block-editor-input').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.press('ArrowUp')
      await page.waitForTimeout(500)

      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null
        return el === null
          ? null
          : {
              cls: el.className,
              focusVisible: el.matches(':focus-visible'),
              boxShadow: getComputedStyle(el).boxShadow,
            }
      })
      expect(focused?.cls).toContain('pill-widget')
      // Keyboard arrival, so the ring rule is live — and still draws nothing.
      expect(focused?.focusVisible).toBe(true)
      expect(focused?.boxShadow).toBe('none')
      // The caret is what says where focus is.
      await expect(page.locator('.pill-widget:focus ~ .drawn-caret')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})
