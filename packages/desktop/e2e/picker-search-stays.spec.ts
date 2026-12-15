// A picker's search field stands above its list, and only the list scrolls (backlog #1615): no
// row passes under the field's glass, as none passes under a menu's header.

import { expect, test } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const MANY = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Moving row
*** Row number 00
*** Row number 01
*** Row number 02
*** Row number 03
*** Row number 04
*** Row number 05
*** Row number 06
*** Row number 07
*** Row number 08
*** Row number 09
*** Row number 10
*** Row number 11
*** Row number 12
*** Row number 13
*** Row number 14
*** Row number 15
*** Row number 16
*** Row number 17
*** Row number 18
*** Row number 19
*** Row number 20
*** Row number 21
*** Row number 22
*** Row number 23
*** Row number 24
*** Row number 25
*** Row number 26
*** Row number 27
*** Row number 28
*** Row number 29
`

test('the picker scrolls its list under no part of the search field', async () => {
  const ws = await launchWith(MANY)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Moving row').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
    await expect(page.locator('.picker-popover')).toBeVisible()
    await expect(page.locator('.picker-search')).toBeFocused()
    await expect(page.locator('.picker-item').nth(8)).toBeVisible()
    const list = page.locator('.picker-list')
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    await list.evaluate((el) => {
      el.scrollTop = 200
    })
    const popover = page.locator('.picker-popover')
    expect(await popover.evaluate((el) => el.scrollTop)).toBe(0)
    const field = present(await page.locator('.picker-search-box').boundingBox())
    const listBox = present(await list.boundingBox())
    expect(listBox.y).toBeGreaterThanOrEqual(field.y + field.height - 0.5)
    const rows = await page.locator('.picker-item').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    const visible = rows.filter((top) => top >= listBox.y - 1 && top <= listBox.y + listBox.height)
    expect(visible.length).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

test('the picker keeps its size and its field in place as the results narrow (#1619)', async () => {
  const ws = await launchWith(MANY)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Moving row').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
    const popover = page.locator('.picker-popover')
    await expect(popover).toBeVisible()
    await expect(page.locator('.picker-item').nth(3)).toBeVisible()
    const field = page.locator('.picker-search-box')
    await page.waitForTimeout(400)
    const before = { popover: present(await popover.boundingBox()), field: present(await field.boundingBox()) }
    await page.keyboard.type('Row number 07')
    await expect(page.locator('.picker-item')).toHaveCount(1)
    await page.waitForTimeout(300)
    const after = { popover: present(await popover.boundingBox()), field: present(await field.boundingBox()) }
    expect(after.popover.width).toBeCloseTo(before.popover.width, 0)
    expect(after.popover.height).toBeCloseTo(before.popover.height, 0)
    expect(after.popover.y).toBeCloseTo(before.popover.y, 0)
    expect(after.field.y).toBeCloseTo(before.field.y, 0)
    // Roomy by default: a 380 px popover, a 32 px field.
    expect(before.popover.width).toBeGreaterThanOrEqual(379)
    expect(before.field.height).toBeGreaterThanOrEqual(31.5)
  } finally {
    await ws.close()
  }
})
