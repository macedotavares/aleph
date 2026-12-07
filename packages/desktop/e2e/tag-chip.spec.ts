// A tag chip on hover (design-system D27, filed 2026-09-28): the remove cross
// sits outside the chip's fill, the whole chip opens the tag, and the name
// takes no underline. The chip keeps its width, so nothing beside it moves.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'

const host = (page: Page) => page
  .locator('.outline-item-row')
  .filter({ has: page.locator('.block-editor-input', { hasText: /^Write the thing$/ }) })
  .first()

test('on hover the cross sits outside the fill, and the chip keeps its width', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    const chip = host(page).locator('.block-tag', { hasText: 'task' })
    const name = chip.locator('.block-tag-name')
    const atRest = { chip: present(await chip.boundingBox()), name: present(await name.boundingBox()) }

    await chip.hover()
    const cross = chip.locator('.block-tag-remove')
    await expect(cross).toBeVisible()
    // The hover animates (e2e/tag-chip-hover-motion.spec.ts): read it settled.
    await expect.poll(() => chip.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
    const hovered = { chip: present(await chip.boundingBox()), name: present(await name.boundingBox()) }
    expect(hovered.chip.width).toBeCloseTo(atRest.chip.width, 0)
    expect(hovered.name.x).toBeCloseTo(atRest.name.x, 0)

    const look = await chip.evaluate((el) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const own = getComputedStyle(el)
      const fill = getComputedStyle(el, '::before')
      const name = inPage(el.querySelector('.block-tag-name'))
      return {
        own: own.backgroundColor,
        fillLeft: parseFloat(fill.left),
        fill: fill.backgroundColor,
        underline: getComputedStyle(name).textDecorationLine,
      }
    })
    expect(look.own).toBe('rgba(0, 0, 0, 0)')
    expect(look.fill).not.toBe('rgba(0, 0, 0, 0)')
    const box = present(await cross.boundingBox())
    expect(box.x + box.width).toBeLessThanOrEqual(hovered.chip.x + look.fillLeft + 0.5)
    expect(look.underline).toBe('none')

    // The cross is neutral ink while the chip is hovered, and red under the
    // pointer (2026-10-07).
    const colourOf = (token: string) => page.evaluate((t) => {
      const probe = document.createElement('span')
      probe.style.color = `var(${t})`
      document.body.appendChild(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    }, token)
    const crossColour = () => cross.evaluate((el) => getComputedStyle(el).color)
    expect(await crossColour()).toBe(await colourOf('--ink-muted'))
    await cross.hover()
    await expect.poll(crossColour).toBe(await colourOf('--danger'))
  } finally {
    await ws.close()
  }
})

test('a click anywhere on the fill opens the tag', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    const chip = host(page).locator('.block-tag', { hasText: 'task' })
    const b = present(await chip.boundingBox())
    // The right padding, beside the name and outside it.
    await chip.click({ position: { x: b.width - 2, y: b.height / 2 } })
    await expect(page.locator('.hoist-title')).toHaveText(['task'])
  } finally {
    await ws.close()
  }
})

test('Tab skips the cross at rest, and reaches it while the chip is hovered', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    const chip = host(page).locator('.block-tag', { hasText: 'task' })
    const name = chip.locator('.block-tag-name')
    const onCross = () => page.evaluate(() => document.activeElement?.classList.contains('block-tag-remove') ?? false)

    // The cross comes before the name in the chip. Shift+Tab from the name
    // steps back past it when it can't be focused (visibility: hidden at rest).
    await page.mouse.move(0, 0)
    await name.focus()
    await expect(name).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    expect(await onCross()).toBe(false)
    expect(await name.evaluate((el) => el === document.activeElement)).toBe(false)

    // Hovered, the cross is reached as it was before the fade (display: none at rest, shown on hover).
    await chip.hover()
    await expect(chip.locator('.block-tag-remove')).toBeVisible()
    await name.focus()
    await page.keyboard.press('Shift+Tab')
    expect(await onCross()).toBe(true)
  } finally {
    await ws.close()
  }
})
