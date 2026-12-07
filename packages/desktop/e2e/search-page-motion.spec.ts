// A search page lists a row and its parent as results of their own; opening
// the parent shows the row a second time, under it. Opening and closing the
// parent moves the row's own result only with the rows around it: it never
// leaves its place to fly in from where the copy under the parent stood
// (the Inbox of 2026-11-16: expanding a collapsed row made its children,
// listed also as its siblings in the search results, reappear on screen
// coming from the top). Both showed one placement, so
// both carried one motion `layoutId`, and motion took them for one element
// (lib/row-layout-group.ts, `resultLayoutScope`).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const STRIPES = 'sp000000-0000-4000-a000-000000000001'
const PARENT = 'sp000000-0000-4000-a000-000000000002'
const CHILD = 'sp000000-0000-4000-a000-000000000003'
const KID_A = 'sp000000-0000-4000-a000-000000000004'
const KID_B = 'sp000000-0000-4000-a000-000000000005'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Stripes
${drawer(STRIPES, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"zebra"}]}}\n')}*** Zebra parent
${drawer(PARENT)}**** zebra child
${drawer(CHILD)}**** kid a
${drawer(KID_A)}**** kid b
${drawer(KID_B)}*** zebra one
*** zebra two
*** zebra three
`

interface Frame { result: number | null; under: number | null }

/**
 * Runs in the page: on every frame for `ms`, the top of the child's own
 * result and of its copy under the parent, page-relative.
 */
function recordChild(page: Page, ms: number) {
  return page.evaluate(({ ms, parent, child }) => new Promise<Frame[]>((resolve) => {
    const frames: Frame[] = []
    const start = performance.now()
    const tick = () => {
      const parentItem = document.querySelector(`.outline-item-row[data-row-block-id="${parent}"]`)?.parentElement ?? null
      let result: number | null = null
      let under: number | null = null
      for (const row of document.querySelectorAll(`.outline-item-row[data-row-block-id="${child}"]`)) {
        const top = Math.round(row.getBoundingClientRect().top * 10) / 10
        if (parentItem?.contains(row) === true) under = top
        else result = top
      }
      frames.push({ result, under })
      if (performance.now() - start < ms) requestAnimationFrame(tick)
      else resolve(frames)
    }
    requestAnimationFrame(tick)
  }), { ms, parent: PARENT, child: CHILD })
}

const rowsOf = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`)

test('opening and closing a result moves its child’s own result only with the rows around it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowsOf(page, STRIPES).first().locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Stripes')
    await expect(rowsOf(page, CHILD)).toHaveCount(1)
    await expect(rowsOf(page, PARENT)).toHaveCount(1)
    const bullet = rowsOf(page, PARENT).locator('.outline-item-bullet').first()

    // Open: the copy under the parent lands there, and the child's result
    // only moves down with the rows the copy pushes.
    let recording = recordChild(page, 900)
    await page.waitForTimeout(30)
    await bullet.click()
    let frames = await recording
    await expect(rowsOf(page, CHILD)).toHaveCount(2)
    const opened = present(frames[frames.length - 1])
    expect(opened.under, JSON.stringify(frames)).not.toBeNull()
    const before = present(present(frames[0]).result)
    for (const f of frames) {
      expect(f.result, JSON.stringify(frames)).not.toBeNull()
      expect(present(f.result), JSON.stringify(frames)).toBeGreaterThanOrEqual(Math.min(before, present(opened.result)) - 1)
      expect(present(f.result), JSON.stringify(frames)).toBeLessThanOrEqual(Math.max(before, present(opened.result)) + 1)
      if (f.under !== null) expect(f.under, JSON.stringify(frames)).toBeLessThanOrEqual(present(opened.under) + 1)
    }

    // Close: the copy goes, and the child's result moves only up with the
    // rows the closing pulls, never leaving its place to fly back in.
    await page.waitForTimeout(400)
    recording = recordChild(page, 900)
    await page.waitForTimeout(30)
    await bullet.click()
    frames = await recording
    await expect(rowsOf(page, CHILD)).toHaveCount(1)
    const closed = present(frames[frames.length - 1])
    expect(closed.under, JSON.stringify(frames)).toBeNull()
    const open = present(present(frames[0]).result)
    for (const f of frames) {
      expect(f.result, JSON.stringify(frames)).not.toBeNull()
      expect(present(f.result), JSON.stringify(frames)).toBeGreaterThanOrEqual(Math.min(open, present(closed.result)) - 1)
      expect(present(f.result), JSON.stringify(frames)).toBeLessThanOrEqual(Math.max(open, present(closed.result)) + 1)
    }
  } finally {
    await ws.close()
  }
})

test('a row Tab moves under an open result still slides there', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowsOf(page, STRIPES).first().locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Stripes')
    await rowsOf(page, PARENT).locator('.outline-item-bullet').first().click()
    await expect(rowsOf(page, KID_B)).toHaveCount(1)
    await page.waitForTimeout(400)
    await rowsOf(page, KID_B).locator('.block-editor-input').click()

    const recording = page.evaluate(({ ms, id }) => new Promise<number[]>((resolve) => {
      const lefts: number[] = []
      const start = performance.now()
      const tick = () => {
        const row = document.querySelector(`.outline-item-row[data-row-block-id="${id}"]`)
        if (row) lefts.push(Math.round(row.getBoundingClientRect().left * 10) / 10)
        if (performance.now() - start < ms) requestAnimationFrame(tick)
        else resolve(lefts)
      }
      requestAnimationFrame(tick)
    }), { ms: 700, id: KID_B })
    await page.waitForTimeout(30)
    await page.keyboard.press('Tab')
    const lefts = await recording
    await expect(rowsOf(page, KID_A).locator('xpath=..').locator(`.outline-item-row[data-row-block-id="${KID_B}"]`)).toHaveCount(1)
    // It travels: frames between where it stood and where it lands.
    const from = present(lefts[0])
    const to = present(lefts[lefts.length - 1])
    expect(to - from, JSON.stringify(lefts)).toBeGreaterThan(10)
    expect(lefts.some((x) => x > from + 2 && x < to - 2), JSON.stringify(lefts)).toBe(true)
  } finally {
    await ws.close()
  }
})
