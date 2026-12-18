// A page's tab strip that outgrows the page fades at the side with more tabs
// beyond it, so it reads as scrollable (backlog #1680, your Inbox of
// 2026-12-18; design-system D169). The fade is two lengths on the strip,
// driven by its own scroll.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

const SHELF = 'tf000000-0000-4000-a000-000000000001'
const child = (n: number) => `tf000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
const names = Array.from({ length: 24 }, (_, n) => `Chapter number ${n + 1} of the long book`)

const source = (count: number) => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf
${drawer(SHELF, ':LAYOUT: tabs\n')}${names
  .slice(0, count)
  .map((name, n) => `**** ${name}\n${drawer(child(n))}`)
  .join('')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`

const fades = (page: Page) =>
  page.locator('.node-tabs-strip').evaluate((el) => {
    const css = getComputedStyle(el)
    return { l: css.getPropertyValue('--tabs-fade-l').trim(), r: css.getPropertyValue('--tabs-fade-r').trim() }
  })

async function open(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, SHELF).locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.app-main:not(.app-main--side) .node-tabs-strip')).toBeVisible()
}

test('an overflowing strip fades at the side with more beyond it, and follows its scroll', async () => {
  const ws = await launchWith(source(24))
  try {
    const { page } = ws
    await open(page)
    const strip = page.locator('.node-tabs-strip')
    expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect.poll(() => fades(page)).toEqual({ l: '0px', r: '24px' })
    await strip.evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect.poll(() => fades(page)).toEqual({ l: '24px', r: '0px' })
    await strip.evaluate((el) => {
      el.scrollLeft = 12
    })
    await expect.poll(async () => parseFloat((await fades(page)).l)).toBeGreaterThan(0)
    await expect.poll(async () => parseFloat((await fades(page)).l)).toBeLessThan(24)
  } finally {
    await ws.close()
  }
})

test('a strip that fits shows no fade', async () => {
  const ws = await launchWith(source(2))
  try {
    const { page } = ws
    await open(page)
    expect(await page.locator('.node-tabs-strip').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)
    expect(await fades(page)).toEqual({ l: '0px', r: '0px' })
  } finally {
    await ws.close()
  }
})
