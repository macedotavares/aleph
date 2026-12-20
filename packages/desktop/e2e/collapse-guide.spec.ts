// A row that collapses takes its guide line with its children: the guide drawn
// on the row itself fades over the collapse and does not hang on as a short
// segment until the children's body unmounts (backlog #1679, your Inbox of
// 2026-12-18). The accent segment of the thread to the active row, drawn on
// that row too, does the same when the row collapses with the active row among
// its children (backlog #1699, your Inbox of 2026-12-19: it hung on at full
// length for the collapse's 280 ms and then vanished at once).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const PARENT = 'ce000000-0000-4000-a000-000000000a01'
const FIRST = 'ce000000-0000-4000-a000-000000000a02'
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

test("the accent segment of the thread leaves with a collapsing row's children, frame by frame", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${PARENT}"]`).first()
    await expect(row).toBeVisible()
    const bullet = row.locator('.outline-item-bullet')
    await bullet.click()
    await expect(bullet).not.toHaveAttribute('data-collapsed', '')
    // The caret in a child puts the thread on the row: its segment is drawn from the bullet down.
    await page.locator(`.app-main .outline-item-row[data-row-block-id="${FIRST}"] .block-editor-input`).first().click()
    const thread = () => row.evaluate((el) => Number(getComputedStyle(el, '::after').opacity))
    await expect.poll(thread).toBe(1)
    // Every frame from the click on: the segment's opacity and whether the children's body is still mounted.
    await row.evaluate((el) => {
      const root = document.documentElement
      const item = el.closest('.outline-item')
      const log: Array<[boolean, boolean, number]> = []
      root.dataset.sampling = 'true'
      const frame = () => {
        const after = getComputedStyle(el, '::after')
        const drawn = after.content !== 'none'
        log.push([item?.querySelector(':scope > .outline-item-children') != null, drawn, drawn ? Number(after.opacity) : 0])
        root.dataset.frames = JSON.stringify(log)
        if (root.dataset.sampling === 'true') requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await bullet.click()
    await expect(row).toHaveAttribute('data-collapsed', 'true')
    await page.waitForTimeout(600)
    const log = await page.evaluate(() => {
      document.documentElement.dataset.sampling = 'false'
      return document.documentElement.dataset.frames ?? '[]'
    })
    const frames = JSON.parse(log) as Array<[boolean, boolean, number]>
    // While the body is mounted and shrinking the segment never rises, and it is gone before the body is.
    const opacities = frames.filter(([mounted]) => mounted).map(([, , opacity]) => opacity)
    opacities.forEach((opacity, i) => {
      if (i > 0) expect(opacity).toBeLessThanOrEqual((opacities[i - 1] ?? 1) + 0.001)
    })
    expect(opacities.length).toBeGreaterThan(4)
    expect(opacities.at(-1)).toBeLessThan(0.1)
    expect(opacities.some((opacity) => opacity < 0.9)).toBe(true)
  } finally {
    await ws.close()
  }
})
