// The sticky trail (ST1, docs/plans/sticky-trail.md): the page's path holds
// at the top of the view once the page scrolls, inside a band that grows by
// its line; the title joins it as it scrolls out, then each row you scroll
// into, and they leave as you scroll back. A section starts it as its icon.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECTS = 'st000000-0000-4000-a000-000000000001'
const ALEPH = 'st000000-0000-4000-a000-000000000002'

const steps = Array.from({ length: 40 }, (_, i) => `***** Step ${i + 1}\n`).join('')
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Projects
${drawer(PROJECTS)}**** Aleph
${drawer(ALEPH)}${steps}**** Another project
`

const trail = (page: Page) => page.locator('.sticky-trail .crumb')
const row = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
/** Scrolls the page there, once it is long enough: an opened branch grows in. */
async function scrollTo(page: Page, top: number): Promise<void> {
  const main = page.locator('.app-main')
  await expect
    .poll(() => main.evaluate((el, y) => (el.scrollTo({ top: y }), el.scrollTop), top))
    .toBe(top)
}

test('the trail holds at the top, and grows by the title and the rows scrolled into', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await row(page, PROJECTS).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Projects')

    // At rest: the path, its first crumb Home's icon, named for the tooltip.
    await expect(trail(page)).toHaveText(['Notebook'])
    await expect(page.locator('.sticky-trail .crumb--icon .crumb-label-hidden')).toHaveText('Notebook')
    await expect(page.locator('.sticky-trail')).not.toHaveAttribute('data-stuck', 'true')

    // Open Aleph, forty rows long.
    await row(page, ALEPH).locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(page.locator('.block-editor-input', { hasText: /^Step 40$/ })).toBeAttached()

    // A little: the trail holds, and the band takes its line.
    await scrollTo(page, 40)
    await expect(page.locator('.sticky-trail')).toHaveAttribute('data-stuck', 'true')
    const band = await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const before = getComputedStyle(inPage(document.querySelector('.main-titlebar')), '::before')
      return parseFloat(before.height)
    })
    expect(band).toBe(52 + 28)

    // Past Aleph's line, into its rows: the title, then Aleph, join.
    await scrollTo(page, 400)
    await expect(trail(page)).toHaveText(['Notebook', 'Projects', 'Aleph'])

    // Aleph's crumb scrolls back to it, which leaves the trail. The mouse
    // clicks the crumb's centre: `locator.click()` first scrolls the crumb
    // into view, and for a sticky element that moves the page to where the
    // element sits in the flow. Under load the page moved before the press,
    // the trail shrank to Home's crumb, and the press landed on it and left
    // the page. A person's click scrolls nothing before it.
    const crumb = await trail(page).last().boundingBox()
    expect(crumb).not.toBeNull()
    await page.mouse.click(present(crumb).x + present(crumb).width / 2, present(crumb).y + present(crumb).height / 2)
    await expect(trail(page)).toHaveText(['Notebook', 'Projects'])
    // The smooth scroll may still be moving when the trail first reads so:
    // wait for Aleph's row to rest, then hold it to where the code aims
    // (`scrollToRow`: the scroller's scroll-padding, the band, the trail
    // and 8 px). A crumb that stopped the scroll early rests short of it
    // (measured 2026-11-20: pressed or by code, the row rests at 88 px, to
    // half a pixel).
    const rowTop = () => row(page, ALEPH).evaluate((el) => el.getBoundingClientRect().top)
    const restingTop = async () => {
      const before = await rowTop()
      await page.waitForTimeout(150)
      const after = await rowTop()
      return after === before ? after : -1
    }
    const aimed = 52 + 28 + 8
    await expect.poll(restingTop).toBeGreaterThanOrEqual(aimed - 1)
    await expect.poll(restingTop).toBeLessThanOrEqual(aimed + 1)

    // Back to the top: the path alone, in its place.
    await scrollTo(page, 0)
    await expect(trail(page)).toHaveText(['Notebook'])
    await expect(page.locator('.sticky-trail')).not.toHaveAttribute('data-stuck', 'true')
  } finally {
    await ws.close()
  }
})

test('a page with no path shows none at rest, and the title once it scrolls out', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await row(page, PROJECTS).locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await row(page, ALEPH).locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(page.locator('.block-editor-input', { hasText: /^Step 40$/ })).toBeAttached()
    await expect(page.locator('.breadcrumb-bar')).toHaveCount(0)

    await scrollTo(page, 400)
    // Home's own page: its title is the section, its icon; then the rows.
    await expect(trail(page)).toHaveText(['Notebook', 'Projects', 'Aleph'])
    await expect(trail(page).first()).toHaveClass(/crumb--icon/)

    // The title's crumb goes back to the top. The mouse presses where the
    // crumb stands, as in the first test: a person's click scrolls nothing
    // before it.
    const crumb = await trail(page).first().boundingBox()
    expect(crumb).not.toBeNull()
    await page.mouse.click(present(crumb).x + present(crumb).width / 2, present(crumb).y + present(crumb).height / 2)
    await expect.poll(() => page.locator('.app-main').evaluate((el) => el.scrollTop)).toBe(0)
    await expect(page.locator('.breadcrumb-bar')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
