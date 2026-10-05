// The caret is drawn (docs/plans/u3c-drawn-caret.md, design-system D47):
// 3px, rounded, in the accent, one element for every surface. It breathes
// beside the focused text only, typing holds it solid for a moment, and
// reduced motion hands it the system's blink. Where it stands is
// `drawn-caret.spec.ts`.

import { expect, test } from '@playwright/test'
import { CLONE_ROW, gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Beta
`

/** The drawn caret, and whether the focused element's native caret is hidden. */
function caretLook(page: Page) {
  return page.evaluate(() => {
    const carets = [...document.querySelectorAll<HTMLElement>('.drawn-caret')]
    const c = carets[0]
    const focused = document.activeElement as HTMLElement
    if (!c) return null
    const cs = getComputedStyle(c)
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    const probe = document.createElement('span')
    probe.style.color = accent
    document.body.appendChild(probe)
    const accentRgb = getComputedStyle(probe).color
    probe.remove()
    return {
      count: carets.length,
      beside: c.parentElement === focused.parentElement,
      shown: cs.display,
      width: cs.width,
      radius: cs.borderRadius,
      accent: cs.backgroundColor === accentRgb,
      animation: cs.animationName,
      held: focused.hasAttribute('data-caret-hold'),
      native: getComputedStyle(focused).caretColor,
    }
  })
}

async function home(page: Page) {
  await page.locator('.sidebar-item-label', { hasText: 'Home' }).first().click()
}

test.describe('the caret', () => {
  test('is drawn 3px and rounded in the accent, breathes, and holds still while you type', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await home(page)
      await page.locator('.block-editor-input', { hasText: /^Alpha$/ }).first().click()

      // Once the caret has been still for a moment, it breathes.
      await expect.poll(() => caretLook(page)).toMatchObject({
        count: 1,
        beside: true,
        shown: 'block',
        width: '3px',
        radius: '1.5px',
        accent: true,
        animation: 'aleph-caret-breathe',
        held: false,
        native: 'rgba(0, 0, 0, 0)',
      })

      // Typing holds it solid.
      await page.keyboard.type('!')
      expect(await caretLook(page)).toMatchObject({ animation: 'none', held: true })
      await expect.poll(() => caretLook(page)).toMatchObject({ animation: 'aleph-caret-breathe', held: false })

      // One caret for the app: focus moves, and the caret moves with it.
      await page.locator('.block-editor-input', { hasText: /^Beta$/ }).first().click()
      await expect.poll(() => caretLook(page)).toMatchObject({ count: 1, beside: true, shown: 'block' })
    } finally {
      await ws.close()
    }
  })

  test('a pill draws the same caret', async () => {
    const ws = await launchWith(CLONE_ROW)
    try {
      const { page } = ws
      await gotoSection(page, 'Home')
      await page.locator('.block-editor-input', { hasText: /^mais coisas$/ }).click()
      await page.keyboard.press('ArrowUp')
      await expect(page.locator('.pill-widget')).toBeFocused()
      await expect.poll(() => caretLook(page)).toMatchObject({ count: 1, shown: 'block', width: '3px', accent: true })
    } finally {
      await ws.close()
    }
  })

  test('blinks as the system draws it under reduced motion', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await home(page)
      await page.locator('.block-editor-input', { hasText: /^Alpha$/ }).first().click()
      await page.waitForTimeout(800)
      expect(await caretLook(page)).toMatchObject({ shown: 'block', animation: 'aleph-caret-blink' })
    } finally {
      await ws.close()
    }
  })
})
