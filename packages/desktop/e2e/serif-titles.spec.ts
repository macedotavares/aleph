// Titles in Source Serif 4 over an outline in Geist (design-system D141,
// docs/plans/serif-titles.md): a page's title, a hoisted row's, a day's
// page's and the continuous Calendar's day headings, each at its pinned
// optical size, a step larger than the Geist it replaced, and as heavy:
// its ink, read from the pixels, within a tenth of the same words set in
// Geist at the old size and weight, in both themes. Settings › Appearance
// no longer offers a face.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { pixelsIn } from './ink.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading list
${drawer('d1410000-0000-4000-a000-000000000001')}**** Middlemarch
${drawer('d1410000-0000-4000-a000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

const style = (el: Locator) =>
  el.evaluate((node) => {
    const s = getComputedStyle(node)
    return {
      family: s.fontFamily,
      size: s.fontSize,
      weight: s.fontWeight,
      variation: s.fontVariationSettings,
      sizing: s.fontOpticalSizing,
      loaded: document.fonts.check(`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`),
    }
  })

/** The darkness the element's text puts down, summed over its pixels. */
async function inkMass(page: Page, el: Locator): Promise<number> {
  const b = present(await el.boundingBox())
  const px = await pixelsIn(page, b)
  const ground = px.at(px.x, px.y)
  const step = 1 / px.scale
  let mass = 0
  for (let y = px.y; y < b.y + b.height; y += step) {
    for (let x = px.x; x < b.x + b.width; x += step) {
      const [r, g, bl] = px.at(x, y)
      mass += Math.abs(r - ground[0]) + Math.abs(g - ground[1]) + Math.abs(bl - ground[2])
    }
  }
  return mass
}

/** The element's ink against its words set beside it in Geist at `size` and 600. */
async function inkAgainstGeist(page: Page, el: Locator, size: string, tracking: string): Promise<number> {
  await el.evaluate((node, [size, tracking]) => {
    const twin = document.createElement('div')
    twin.id = 'geist-twin'
    twin.textContent = node.textContent
    const s = getComputedStyle(node)
    Object.assign(twin.style, {
      position: 'fixed', left: '0', top: '0', zIndex: '9999', padding: '4px', whiteSpace: 'nowrap',
      // The page's ground, the title's own: the window's top left is the
      // sidebar's, whose switcher stands there off the Mac (D143).
      background: 'var(--color-bg)', color: s.color,
      fontFamily: 'var(--font-ui)', fontSize: size, fontWeight: '600', letterSpacing: tracking, lineHeight: s.lineHeight,
    })
    document.body.append(twin)
  }, [size, tracking] as const)
  const twin = page.locator('#geist-twin')
  const theirs = await inkMass(page, twin)
  await twin.evaluate((n) => { n.remove() })
  return (await inkMass(page, el)) / theirs
}

test('titles and day headings are set in Source Serif at their pinned optical sizes, as heavy as Geist was, and Settings offers no face', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // A day's page: the Calendar opens on today.
    await gotoSection(page, 'Calendar')
    const date = page.locator('.section-title').first()
    await expect(date).toBeVisible()
    await page.waitForTimeout(300)
    const dated = await style(date)
    expect(dated.family).toMatch(/^"Source Serif 4 Variable"/)
    expect(dated.size).toBe('29px')
    expect(dated.weight).toBe('600')
    expect(dated.sizing).toBe('none')
    expect(dated.variation).toBe('"opsz" 18')
    expect(dated.loaded).toBe(true)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.waitForTimeout(200)
      const ratio = await inkAgainstGeist(page, date, '26px', '-0.021em')
      expect(Math.abs(ratio - 1), `the date title's ink ${(ratio * 100).toFixed(0)}% of Geist's (${scheme})`).toBeLessThanOrEqual(0.1)
    }
    await page.emulateMedia({ colorScheme: 'light' })

    // A page's title, and a hoisted row's; the rows under them stay in Geist.
    await gotoSection(page, 'Notebook')
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Reading list$/ }) }).first()
    await expect(row).toBeVisible()
    expect((await style(page.locator('.section-title').first())).family).toMatch(/^"Source Serif 4 Variable"/)
    expect((await style(row.locator('.block-editor-input'))).family).toMatch(/^"Geist Variable"/)
    await row.locator('.outline-item-bullet').first().dblclick()
    const hoisted = page.locator('.hoist-title')
    await expect(hoisted).toHaveText('Reading list')
    await page.waitForTimeout(400)
    const title = await style(hoisted)
    expect(title.family).toMatch(/^"Source Serif 4 Variable"/)
    expect(title.size).toBe('29px')
    expect(title.variation).toBe('"opsz" 18')

    // The continuous Calendar's day headings: a step larger, their own optical size.
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    // The face is gone from Appearance; the text size and the page width stay.
    await expect(page.getByRole('radiogroup', { name: 'Text size' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Page width' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Font' })).toHaveCount(0)
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Calendar' }).click()
    await page.getByRole('switch', { name: 'Continuous scrolling' }).click()
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Calendar')
    // Today's heading: the stream lists the days ahead above it, out of view.
    const heading = page.locator('.day-stream .day-heading-line', { has: page.locator('.today-marker') }).locator('.day-heading-label')
    await expect(heading).toBeVisible()
    await page.waitForTimeout(400)
    const day = await style(heading)
    expect(day.family).toMatch(/^"Source Serif 4 Variable"/)
    expect(day.size).toBe('21px')
    expect(day.weight).toBe('600')
    expect(day.variation).toBe('"opsz" 16')
    const ratio = await inkAgainstGeist(page, heading, '19px', '-0.013em')
    expect(Math.abs(ratio - 1), `the day heading's ink ${(ratio * 100).toFixed(0)}% of Geist's`).toBeLessThanOrEqual(0.1)
  } finally {
    await ws.close()
  }
})
