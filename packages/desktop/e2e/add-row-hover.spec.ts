// The add row's + darkens with its label, in the frame the pointer enters or
// leaves (design-system rule 2, D32; U4 drift 2). The + is drawn as a bullet,
// whose colour fades under the pointer, but here it follows the row's hover.
// Both themes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First row
*** Second row
*** Third row
`

const BULLET = '.app-main .outline-item-add-bullet'

/** In the next animation frame: the colour transitions on the + and its computed colour. */
function nextFrame(page: Page) {
  return page.evaluate(
    (selector) =>
      new Promise<{ transitions: string[]; color: string }>((resolve) => {
        requestAnimationFrame(() => {
          const el = document.querySelector(selector)
          if (!el) throw new Error('no add row')
          const transitions = el
            .getAnimations()
            .filter((a): a is CSSTransition => a instanceof CSSTransition)
            .map((a) => `${a.transitionProperty} ${String(a.effect?.getComputedTiming().duration)}`)
          resolve({ transitions, color: getComputedStyle(el).color })
        })
      }),
    BULLET,
  )
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the + follows the add row's hover in one frame, in and out (${scheme})`, async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'no-preference' })
      await gotoSection(page, 'Notebook')
      const bullet = page.locator(BULLET).first()
      await expect(bullet).toBeVisible()
      await page.mouse.move(2, 2)
      await page.waitForTimeout(300)
      const rest = await nextFrame(page)

      const box = present(await bullet.boundingBox())
      const over = () => page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2)

      await over()
      const entered = await nextFrame(page)
      expect(entered.transitions, 'no colour transition runs as the pointer enters').toEqual([])
      await page.waitForTimeout(300)
      const settledIn = await nextFrame(page)
      expect(settledIn.color, 'the hover darkens the +').not.toBe(rest.color)
      expect(entered.color, 'the + is at its hover colour in the first frame').toBe(settledIn.color)

      await page.mouse.move(2, 2)
      const left = await nextFrame(page)
      expect(left.transitions, 'no colour transition runs as the pointer leaves').toEqual([])
      await page.waitForTimeout(300)
      const settledOut = await nextFrame(page)
      expect(settledOut.color).toBe(rest.color)
      expect(left.color, 'the + is at rest colour in the first frame').toBe(settledOut.color)
    } finally {
      await ws.close()
    }
  })
}
