// Back and Forward return to Network scrolled as it was (backlog #2191): the main column keeps each view's scroll
// with its place in history (`useHistoryScroll`), and Network's rows arrive after it mounts. One copy of the app
// whose person shares forty nodes, so that By me runs past the window. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { drawer, heading } from '../test-support/org-headings.js'
import { MAIN, makeIdentity } from './shared-node-support.js'
import { group, withStand } from './network-support.js'
import { gotoSection } from './workspace.js'

const NOTEBOOK = '00000000-0000-0000-0000-000000000008'
const id = (n: number): string => `7d000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const IDS = Array.from({ length: 40 }, (_, i) => id(i + 1))
const name = (n: number): string => `Errand ${String(n).padStart(2, '0')}`
const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Notebook
${drawer(NOTEBOOK)}${IDS.map((each, i) => heading(3, name(i + 1), each)).join('')}`

/** Where the main column is scrolled to, and the first By me row that starts inside it. */
const place = (page: Page): Promise<{ top: number; first: string | undefined }> =>
  page.evaluate(() => {
    const main = document.querySelector<HTMLElement>('.app-main')
    if (main === null) return { top: -1, first: undefined }
    const edge = main.getBoundingClientRect().top
    const rows = [...main.querySelectorAll<HTMLElement>('.references-entry .outline-item-row')]
    return { top: Math.round(main.scrollTop), first: rows.find((row) => row.getBoundingClientRect().top >= edge)?.innerText.trim() }
  })

test('Back and Forward return to Network scrolled as it was', async () => {
  test.setTimeout(180_000)
  await withStand(async ({ open }) => {
    const { page } = await open(TREE)
    await makeIdentity(page)
    await gotoSection(page, 'Notebook')
    const shared = await page.evaluate(async (nodes) => {
      const bridge = Reflect.get(globalThis, 'aleph') as {
        sharingSetName(name: string): Promise<{ ok: boolean }>
        sharingShare(node: string): Promise<{ ok: boolean }>
      }
      await bridge.sharingSetName('Ana Lima')
      const answers = []
      for (const node of nodes) answers.push((await bridge.sharingShare(node)).ok)
      return answers.filter(Boolean).length
    }, IDS)
    expect(shared).toBe(IDS.length)

    await gotoSection(page, 'Network')
    const rows = group(page, 'By me').locator('.outline-item-row')
    await expect(rows).toHaveCount(IDS.length, { timeout: 30_000 })
    await page.locator('.app-main').hover()
    await page.mouse.wheel(0, 900)
    await expect.poll(async () => (await place(page)).top).toBeGreaterThan(600)
    await page.waitForTimeout(500)
    const left = await place(page)

    await gotoSection(page, 'Notebook')
    await expect(page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id(1)}"]`)).toBeVisible()
    const back = page.getByRole('button', { name: /^Back/ }).first()
    await back.click()
    await expect(rows).toHaveCount(IDS.length)
    await expect.poll(() => place(page)).toEqual(left)

    await page
      .getByRole('button', { name: /^Forward/ })
      .first()
      .click()
    await expect(group(page, 'By me')).toHaveCount(0)
    await back.click()
    await expect(rows).toHaveCount(IDS.length)
    await expect.poll(() => place(page)).toEqual(left)
    // It stays there once the page has settled.
    await page.waitForTimeout(1500)
    expect(await place(page)).toEqual(left)
  })
})
