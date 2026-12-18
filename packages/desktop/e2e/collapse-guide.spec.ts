// A row that collapses takes its guide line with its children: the guide drawn
// on the row itself fades over the collapse and does not hang on as a short
// segment until the children's body unmounts (backlog #1679, your Inbox of
// 2026-12-18).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const PARENT = 'ce000000-0000-4000-a000-000000000a01'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Parent
${drawer(PARENT)}**** First child
${drawer('ce000000-0000-4000-a000-000000000a02')}**** Second child
${drawer('ce000000-0000-4000-a000-000000000a03')}`

test("a collapsing row's own guide fades with its children, not after them", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${PARENT}"]`).first()
    await expect(row).toBeVisible()
    const bullet = row.locator('.outline-item-bullet')
    const children = row.locator('xpath=..').locator('> .outline-item-children')
    const guide = () => row.evaluate((el) => Number(getComputedStyle(el, '::before').opacity))
    // A row with children starts folded: open it first.
    await expect(bullet).toHaveAttribute('data-collapsed', '')
    await bullet.click()
    await expect(bullet).not.toHaveAttribute('data-collapsed', '')
    await page.waitForTimeout(500)
    expect(await guide()).toBe(1)
    await bullet.click()
    // Mid-collapse (280 ms in all, after the click's 100 ms wait): the children's body is still mounted, and the guide is on its way out.
    await expect(row).toHaveAttribute('data-collapsed', 'true')
    await page.waitForTimeout(140)
    await expect(children).toHaveCount(1)
    expect(await guide()).toBeLessThan(0.9)
    await expect(children).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
