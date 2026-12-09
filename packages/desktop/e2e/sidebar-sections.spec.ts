// The sidebar's sections under its main ones fold (TASKS.md, Sidebar; your
// answer of 2026-10-16): Pinned's head folds it, its title staying where it
// is, the chevron at the head's right under the pointer, as a Mac
// sidebar's; folded stays folded across a reload, a view state of this Mac;
// folding keeps the rows, so their halos aren't drawn anew (2026-10-16).
// The workspace and the sections stay put while the lists under them scroll
// (the Inbox, 2026-10-28). Settings sits across from the bottom group's
// disclosure, on its line (the word, 2026-11-09).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { centreBelow, elementInk, inkIn, pixelsDiffer, textInk } from './ink.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-16 Fri 09:00]'
const { drawer } = madeAt(STAMP)
const ALPHA = 'ss000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project Alpha
${drawer(ALPHA)}**** a step
** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ALPHA}][Project Alpha]]
`

test('Pinned folds from its head, its title in place, and stays folded across a reload', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const head = page.locator('.sidebar-section-head', { hasText: 'Pinned' })
    const chevron = head.locator('.sidebar-section-chevron')
    await page.mouse.move(600, 400)
    await expect(chevron).toHaveCSS('visibility', 'hidden')
    const box = present(await head.boundingBox())
    await page.mouse.move(box.x + 30, box.y + box.height / 2)
    await expect(chevron).toHaveCSS('visibility', 'visible')
    // The chevron at the head's right.
    const mark = present(await chevron.boundingBox())
    expect(mark.x + mark.width).toBeGreaterThan(box.x + box.width - 16)

    const title = await page.locator('.sidebar-section-title', { hasText: 'Pinned' }).boundingBox()
    // The pinned row's halo (a collapsed row with content), marked to tell
    // whether it is drawn anew.
    const halo = page.locator('.sidebar-section .outline-item-bullet-halo')
    await expect(halo).toHaveCount(1)
    await halo.evaluate((el) => { el.setAttribute('data-probe', '') })
    await page.mouse.click(box.x + 30, box.y + box.height / 2)
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.sidebar-row-name')).toBeHidden()
    expect(await page.locator('.sidebar-section-title', { hasText: 'Pinned' }).boundingBox()).toEqual(title)
    // Opened again, the same rows: the halo was never drawn anew.
    await page.mouse.click(box.x + 30, box.y + box.height / 2)
    await expect(page.locator('.sidebar-row-name')).toBeVisible()
    await expect(page.locator('.sidebar-section .outline-item-bullet-halo[data-probe]')).toHaveCount(1)
    await page.mouse.click(box.x + 30, box.y + box.height / 2)
    await expect(head).toHaveAttribute('aria-expanded', 'false')

    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.sidebar-row-name')).toBeHidden()
    await head.click()
    await expect(page.locator('.sidebar-row-name')).toHaveText('Project Alpha')
  } finally {
    await ws.close()
  }
})

// Folding is motion rule 2's: the body shrinks and grows on the disclosure's
// tween (the Inbox, 2026-10-18), Pinned's and the bottom group's alike.
test('Pinned and the bottom group fold on a tween, through heights between', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Heights of `selector` on every frame for `ms`, from now.
    const heights = (selector: string, ms: number) =>
      page.evaluate(({ selector, ms }) => new Promise<number[]>((resolve) => {
        const out: number[] = []
        const end = performance.now() + ms
        const tick = () => {
          const el = document.querySelector(selector)
          out.push(el === null ? 0 : Math.round(el.getBoundingClientRect().height))
          if (performance.now() < end) requestAnimationFrame(tick)
          else resolve(out)
        }
        requestAnimationFrame(tick)
      }), { selector, ms })
    const between = (h: number[]) => {
      const top = Math.max(...h)
      return h.filter((x) => x > 2 && x < top - 2).length
    }

    const head = page.locator('.sidebar-section-head', { hasText: 'Pinned' })
    let sampled = heights('.sidebar-section-body', 600)
    await head.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(page.locator('.sidebar-row-name')).toBeHidden()
    sampled = heights('.sidebar-section-body', 600)
    await head.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(page.locator('.sidebar-row-name')).toBeVisible()

    const fold = page.locator('.sidebar-fold-toggle')
    sampled = heights('.sidebar-folded-body', 600)
    await fold.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(page.locator('.sidebar-folded .sidebar-item-label', { hasText: 'Library' })).toBeVisible()
    sampled = heights('.sidebar-folded-body', 600)
    await fold.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(page.locator('.sidebar-folded .sidebar-item-label', { hasText: 'Library' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A pinned row's own rows open and close as a row's children do in the
// outline, on the disclosure's tween (the Inbox, 2026-11-15: they appeared
// and went in one frame). Recent's rows are the same row.
test('a pinned row opens and closes its rows on a tween, through heights between', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const heights = (ms: number) =>
      page.evaluate((ms) => new Promise<number[]>((resolve) => {
        const out: number[] = []
        const end = performance.now() + ms
        const tick = () => {
          const el = document.querySelector('.sidebar-outline .outline-item-children')
          out.push(el === null ? 0 : Math.round(el.getBoundingClientRect().height))
          if (performance.now() < end) requestAnimationFrame(tick)
          else resolve(out)
        }
        requestAnimationFrame(tick)
      }), ms)
    const between = (h: number[]) => {
      const top = Math.max(...h)
      return h.filter((x) => x > 2 && x < top - 2).length
    }
    const bullet = page.locator('.sidebar-outline .outline-item-row', { hasText: 'Project Alpha' }).locator('.outline-item-bullet')
    const step = page.locator('.sidebar-row-name', { hasText: 'a step' })
    await expect(step).toHaveCount(0)
    let sampled = heights(900)
    await bullet.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(step).toBeVisible()
    sampled = heights(900)
    await bullet.click()
    expect(between(await sampled)).toBeGreaterThan(2)
    await expect(step).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the chevron folds the bottom group with one of its sections in view, which opened it', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    // Arriving at Properties opens the group, its row showing where you are.
    await gotoSection(page, 'Properties')
    const library = page.locator('.sidebar-folded .sidebar-item-label', { hasText: 'Library' })
    await expect(library).toBeVisible()
    // The chevron folds it there too (the Inbox, 2026-11-13: it did nothing).
    const fold = page.locator('.sidebar-fold-toggle')
    await fold.click()
    await expect(library).toHaveCount(0)
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await fold.click()
    await expect(library).toBeVisible()
    await fold.click()
    await expect(library).toHaveCount(0)
    // Arriving at one of its sections opens it again: Home, then Back.
    await gotoSection(page, 'Notebook')
    await expect(library).toHaveCount(0)
    const back = present(await page.getByRole('button', { name: 'Back', exact: true }).boundingBox())
    await page.mouse.click(back.x + back.width / 2, back.y + back.height / 2)
    await expect(library).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('Settings stands across from the disclosure, the two glyphs on one line', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const fold = page.locator('.sidebar-fold-toggle')
    const settings = page.getByRole('button', { name: 'Settings', exact: true })
    // Each as far in from its edge of the sidebar, inside its divider.
    const side = await page.locator('.sidebar').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.left + el.clientLeft, width: el.clientWidth }
    })
    const [f, s] = [present(await fold.boundingBox()), present(await settings.boundingBox())]
    expect(Math.abs((f.x - side.x) - (side.x + side.width - (s.x + s.width)))).toBeLessThanOrEqual(0.5)
    await page.mouse.move(600, 300)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      for (const state of ['folded', 'open']) {
        await page.waitForTimeout(400)
        const off = centreBelow(await elementInk(page, settings), await elementInk(page, fold))
        expect(Math.abs(off), `the gear ${off.toFixed(2)}px below the chevron (${scheme}, ${state})`).toBeLessThanOrEqual(0.75)
        await fold.click()
        await page.mouse.move(600, 300)
      }
    }
  } finally {
    await ws.close()
  }
})

test('the sections stay put while Pinned and Recent scroll under them, their heads at the top', async () => {
  // Sixty pinned pages, more than the window holds.
  const ids = Array.from({ length: 60 }, (_, i) => `ss000000-0000-4000-b000-${String(i).padStart(12, '0')}`)
  const org = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${ids.map((id, i) => `*** Page ${i}\n${drawer(id)}`).join('')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}${ids.map((id, i) => `*** [[id:${id}][Page ${i}]]\n`).join('')}`
  const ws = await launchWith(org)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const lists = page.locator('.sidebar-lists')
    await expect(page.locator('.sidebar-outline .outline-item-row')).toHaveCount(60)
    const home = page.locator('.sidebar-sections .sidebar-item', { hasText: 'Notebook' })
    const before = present(await home.boundingBox()).y
    const scrolled = await lists.evaluate((el) => {
      el.scrollTop = 400
      return { top: el.scrollTop, overflows: el.scrollHeight > el.clientHeight }
    })
    expect(scrolled).toEqual({ top: 400, overflows: true })
    await page.waitForTimeout(100)
    expect(present(await home.boundingBox()).y).toBe(before)
    // The whole sidebar never scrolls; its lists do.
    expect(await page.locator('.sidebar-sections').evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)

    // Pinned's head stays at the lists' top while its rows scroll, and they
    // fade out before they reach it (D112).
    const head = page.locator('.sidebar-lists .sidebar-section-head').first()
    const listsTop = present(await lists.boundingBox()).y
    expect(Math.abs(present(await head.boundingBox()).y - listsTop)).toBeLessThanOrEqual(1)
    // Its rows fade out before they reach it: none draws under the head.
    const headBox = present(await head.boundingBox())
    const under = await inkIn(page, { x: headBox.x + headBox.width * 0.55, y: headBox.y, width: headBox.width * 0.4, height: headBox.height })
    expect(under, 'ink under the head, right of its title').toBeNull()
    // At rest the first row draws whole: its ink as with no mask at all.
    await lists.evaluate((el) => { el.scrollTop = 0 })
    await page.waitForTimeout(200)
    const first = page.locator('.sidebar-outline .outline-item-row').first()
    const masked = await first.evaluate((el) => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return inPage(el.closest('.sidebar-section-body')).getAnimations().length })
    expect(masked).toBeGreaterThan(0)
    const clip = present(await first.boundingBox())
    const atRest = await page.screenshot({ clip })
    await page.addStyleTag({ content: '.sidebar-lists .sidebar-section-body { mask-image: none !important; }' })
    await page.waitForTimeout(200)
    expect(await pixelsDiffer(page, atRest, await page.screenshot({ clip })), 'the first row at rest, against no mask').toBeLessThanOrEqual(4)
  } finally {
    await ws.close()
  }
})

// The Notebook's icon is a notebook, and its ink centres on its label's
// capital N within 0.75 px, in both themes (global rule, measure alignment from pixels).
test('the Notebook row draws a notebook icon centred on its label', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const row = page.locator('.sidebar-item', { has: page.locator('.sidebar-item-label', { hasText: 'Notebook' }) })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(150)
      const icon = await elementInk(page, row.locator('.sidebar-item-icon'), 1)
      const letter = await textInk(page, row.locator('.sidebar-item-label'), 'N')
      expect(Math.abs(centreBelow(icon, letter)), `the icon's centre against the N's, ${theme}`).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})
