// The caret breathes in the accent colour (docs/plans/ui-polish.md §3):
// the focused editor runs the loop, typing holds it solid for a moment, and
// reduced motion hands the caret back to the system's blink.

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Beta
`

/** The caret's computed style on the row reading `title`. */
function caretStyle(page: Page, title: string) {
  return page.evaluate((title) => {
    const el = [...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => e.textContent === title)!
    const cs = getComputedStyle(el)
    return {
      focused: document.activeElement === el,
      animation: cs.animationName,
      caretAnimation: (cs as CSSStyleDeclaration & { caretAnimation: string }).caretAnimation,
      held: el.hasAttribute('data-caret-hold'),
    }
  }, title)
}

test.describe('the caret', () => {
  test('breathes in the focused row, and holds still while you type', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await page.locator('.sidebar-item-label', { hasText: 'Home' }).first().click()
      await page.locator('.block-editor-input', { hasText: /^Alpha$/ }).first().click()

      // Once the caret has been still for a moment, it breathes.
      await expect
        .poll(() => caretStyle(page, 'Alpha'))
        .toEqual({ focused: true, animation: 'aleph-caret-breathe', caretAnimation: 'manual', held: false })

      // Only the focused row runs the loop.
      expect((await caretStyle(page, 'Beta')).animation).toBe('none')

      // Typing holds it solid.
      await page.keyboard.type('!')
      expect(await caretStyle(page, 'Alpha!')).toMatchObject({ animation: 'none', held: true })
      await expect.poll(() => caretStyle(page, 'Alpha!')).toMatchObject({ animation: 'aleph-caret-breathe', held: false })
    } finally {
      await ws.close()
    }
  })

  test('blinks as the system draws it under reduced motion', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.locator('.sidebar-item-label', { hasText: 'Home' }).first().click()
      await page.locator('.block-editor-input', { hasText: /^Alpha$/ }).first().click()
      await page.waitForTimeout(800)
      expect(await caretStyle(page, 'Alpha')).toMatchObject({ animation: 'none', caretAnimation: 'auto' })
    } finally {
      await ws.close()
    }
  })
})
