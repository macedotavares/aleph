// The style tests hold three derivations as the stylesheets write them
// (chrome-metrics, row-metrics and sidebar-metrics, test audit RB9). Here
// each is measured on the page, at the default text size and at Large, in
// both themes where a mark sits beside text: the chrome band's lengths and
// the button row's centring on its line, the first row clear of the band, a
// row's reference count and tag pills centred on its first text line, and a
// sidebar row keeping its height whatever is selected or sitting in it.

import { expect, test, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-12-09 Wed 09:00]')
const TARGET = 'cm000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Weekly sales  :meeting:
${drawer(TARGET)}*** Points back to [[id:${TARGET}][Weekly sales]]
${drawer('cm000000-0000-4000-a000-000000000002')}*** A plain row
${drawer('cm000000-0000-4000-a000-000000000003')}`

type Size = 'default' | 'large'
type Theme = 'light' | 'dark'

async function setLook(page: Page, size: Size, theme: Theme): Promise<void> {
  await page.evaluate(
    ([s, t]) => {
      document.documentElement.setAttribute('data-theme', t)
      if (s === 'large') document.documentElement.setAttribute('data-text-size', 'large')
      else document.documentElement.removeAttribute('data-text-size')
    },
    [size, theme] as const,
  )
}

const centre = (i: { top: number; bottom: number }) => (i.top + i.bottom) / 2

test('the chrome band is 12px more than the button row, which stands on its centre line, and the first row starts clear of it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    for (const size of ['default', 'large'] as const) {
      await setLook(page, size, 'light')
      const m = await page.evaluate(() => {
        const inPage = <T>(v: T | null | undefined): T => {
          if (v === null || v === undefined) throw new Error('expected a value')
          return v
        }
        const root = getComputedStyle(document.documentElement)
        const bar = inPage(document.querySelector('.main-titlebar')).getBoundingClientRect()
        const band = getComputedStyle(inPage(document.querySelector('.main-titlebar')), '::before')
        const main = getComputedStyle(inPage(document.querySelector('.app-main:not(.app-main--side)')))
        const probe = document.createElement('div')
        probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--chrome-inset)'
        document.body.appendChild(probe)
        const inset = probe.getBoundingClientRect().width
        probe.remove()
        return {
          top: parseFloat(root.getPropertyValue('--titlebar-top')),
          height: parseFloat(root.getPropertyValue('--titlebar-height')),
          bar: { top: bar.top, height: bar.height },
          band: parseFloat(band.height),
          inset,
          padding: parseFloat(main.paddingTop),
          scrollPadding: parseFloat(main.scrollPaddingTop),
        }
      })
      // 6 + 40 + 6 at every text size: the chrome does not follow the type scale.
      expect(m.band, `${size}: the band`).toBe(2 * m.top + m.height)
      expect(m.bar, `${size}: the button row, one gap below the top`).toEqual({ top: m.top, height: m.height })
      expect(m.inset, `${size}: the inset`).toBe(m.band + 8)
      expect(m.padding, `${size}: the content's padding`).toBe(m.inset)
      expect(m.scrollPadding, `${size}: the scroll padding`).toBe(m.inset)
      // The row's centre is the band's.
      expect(m.bar.top + m.bar.height / 2, `${size}: the row on the band's centre line`).toBe(m.band / 2)
      // The first row's box starts at or below the inset, so none shows under the band.
      const first = present(await page.locator('.app-main:not(.app-main--side) .outline-item-row').first().boundingBox())
      expect(first.y, `${size}: the first row clear of the band`).toBeGreaterThanOrEqual(m.inset - 0.5)
    }
  } finally {
    await ws.close()
  }
})

test("a button in the titlebar draws its glyph on the band's centre line, in both themes", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    for (const size of ['default', 'large'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await setLook(page, size, theme)
        const band = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.main-titlebar') ?? document.body, '::before').height))
        const buttons = page.locator('.main-titlebar-left button')
        const n = await buttons.count()
        expect(n, 'the titlebar holds buttons').toBeGreaterThan(0)
        for (let i = 0; i < n; i++) {
          const button = buttons.nth(i)
          if (!(await button.isVisible())) continue
          const ink = await elementInk(page, button, 0)
          expect(Math.abs(centre(ink) - band / 2), `${size}, ${theme}: button ${i} centre ${centre(ink)} on ${band / 2}`).toBeLessThanOrEqual(0.75)
        }
      }
    }
  } finally {
    await ws.close()
  }
})

test("a row's reference count and tag pill centre on its first text line, at both text sizes, in both themes", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.outline-item-row', { hasText: 'Weekly sales' }).first()
    const count = row.locator('.block-reference-count')
    await expect(count).toBeVisible()
    const pill = row.locator('.block-tag').first()
    await expect(pill).toBeVisible()
    for (const size of ['default', 'large'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await setLook(page, size, theme)
        const at = `${size}, ${theme}`
        // The capitals' ink is the line the eye reads; the badge's digit and the pill's box sit on it.
        const caps = await textInk(page, row.locator('.block-title-cell'), 'W')
        const digit = await textInk(page, count, '1')
        expect(Math.abs(centreBelow(digit, caps)), `${at}: the count's digit on the first line`).toBeLessThanOrEqual(0.75)
        const box = present(await pill.boundingBox())
        const off = box.y + box.height / 2 - centre(caps)
        expect(Math.abs(off), `${at}: the pill's box ${off.toFixed(2)}px off the first line`).toBeLessThanOrEqual(0.75)
        // The count is the 20px box outliner.css sizes it to; the pill is the chip's 19px (D1,
        // outline.css in packages/look, whose last rule for .block-tag wins over its first, 20px).
        expect(present(await count.boundingBox()).height, `${at}: the count's height`).toBe(20)
        expect(box.height, `${at}: the pill's height`).toBe(19)
      }
    }
  } finally {
    await ws.close()
  }
})

test('a sidebar row keeps its height selected or not, and with the Today button showing or gone', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const heights = () =>
      page.locator('.sidebar-item').evaluateAll((els) =>
        els.map((el) => ({
          label: el.querySelector('.sidebar-item-label')?.textContent ?? '',
          height: el.getBoundingClientRect().height,
          active: el.classList.contains('sidebar-item--active'),
        })),
      )
    for (const size of ['default', 'large'] as const) {
      await setLook(page, size, 'light')
      await gotoSection(page, 'Notebook')
      const rows = (await heights()).filter((r) => r.label !== '')
      expect(rows.length, `${size}: the sidebar's rows`).toBeGreaterThan(2)
      expect(rows.filter((r) => r.active).length, `${size}: one row selected`).toBe(1)
      // Every row, the selected one and the Calendar's with its button, is one height.
      const first = present(rows[0]).height
      for (const r of rows) expect(r.height, `${size}: ${r.label} selected=${String(r.active)}`).toBeCloseTo(first, 1)
      // Selecting another row moves none of them.
      await gotoSection(page, 'Calendar')
      const after = (await heights()).filter((r) => r.label !== '')
      expect(
        after.map((r) => r.height),
        `${size}: a press on another row`,
      ).toEqual(rows.map((r) => r.height))
      // The Today button is on the Calendar row's line when it is shown, and the row stays the same height.
      const today = page.locator('.sidebar-item-action')
      if ((await today.count()) > 0) {
        const calendar = present(await page.locator('.sidebar-item', { hasText: 'Calendar' }).boundingBox())
        expect(calendar.height, `${size}: the Calendar row with its button`).toBeCloseTo(first, 1)
      }
    }
  } finally {
    await ws.close()
  }
})
