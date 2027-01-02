// The page's View options open in line under its title (design-system D147,
// backlog #73, docs/plans/view-options-in-line.md): the title's button, the
// view's chip above the list and the title's menu open them under the title
// and its "Made in" line, above the Properties; they stay open while the rows
// are clicked; the button again, Esc or leaving the page closes them. A row's
// chip and menu keep the floating panel. Held from element boxes, and from a
// frame recorder for the grow and the shrink, on a short page and a 400-row one.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import { editorWithText, rowOf, rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'
import { choose } from './dropdowns.js'

const id = (n: number) => `vo000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const ERRANDS = id(1)
const SOUP = id(2)
const LONG = id(3)
const PANTRY = id(4)
const TEMPO = id(5)
const SERVES = id(6)
const ORIGIN = id(7)

const rows = (parent: string, from: number, count: number, base: number) =>
  Array.from({ length: count }, (_, i) => `**** ${parent} ${String(from + i)}\n${drawer(id(base + i))}`).join('')

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Errands
${drawer(ERRANDS)}**** Post a parcel
${drawer(id(11))}**** Buy stamps
${drawer(id(12))}**** Call the plumber
${drawer(id(13))}*** Soup
${drawer(SOUP, ':tempo: 40\n:serves: 4\n:origin: Alentejo\n:SORT: text\n')}${rows('Step', 1, 60, 1000)}*** A long list
${drawer(LONG)}${rows('Row', 1, 400, 2000)}*** Pantry
${drawer(PANTRY, ':SORT: text\n')}**** Rice
${drawer(id(14))}**** Beans
${drawer(id(15))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** tempo
${drawer(TEMPO, ':TYPE: number\n:MULTI: false\n')}*** serves
${drawer(SERVES, ':TYPE: number\n:MULTI: false\n')}*** origin
${drawer(ORIGIN, ':TYPE: free\n:MULTI: false\n')}`

const MAIN = '.app-main:not(.app-main--side)'
const CARD = `${MAIN} .page-view-options .view-panel`
const FLOATING = '.overlay-surface.view-panel'
const WRAPPER = `${MAIN} .hoist-title-wrapper`
const BUTTON = `${WRAPPER} .page-view-button`

type Theme = 'light' | 'dark'

async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(400)
}

/** The Notebook's root: Home opens on the page last walked to, so press up until no page title is left. */
async function toNotebook(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  for (let i = 0; i < 5 && (await page.locator(`${MAIN} .hoist-title`).count()) > 0; i++) {
    await page.keyboard.press('Meta+Shift+.')
    await page.waitForTimeout(300)
  }
}

async function hoist(page: Page, name: string): Promise<void> {
  await toNotebook(page)
  await rowWithText(page, name).locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText([name])
  await page.waitForTimeout(400)
}

async function openByButton(page: Page): Promise<void> {
  await page.locator(WRAPPER).hover()
  await page.locator(BUTTON).click()
  await expect(page.locator(CARD)).toBeVisible()
  await page.waitForTimeout(400)
}

const box = async (el: Locator) => present(await el.boundingBox())
const top = async (el: Locator) => (await box(el)).y
const bottom = async (el: Locator) => {
  const b = await box(el)
  return b.y + b.height
}

/** A frame recorder: the wrapper's height, the first row's top and the card's bottom on every frame for `ms`. */
interface Frame {
  t: number
  h: number
  rowTop: number
  wrapperBottom: number
}
function record(page: Page, rowText: string, ms: number): Promise<Frame[]> {
  return page.evaluate(
    ([text, duration]) =>
      new Promise<Frame[]>((resolve) => {
        const frames: Frame[] = []
        const start = performance.now()
        const row = (): Element | null =>
          [...document.querySelectorAll('.app-main:not(.app-main--side) .block-editor-input')].find((e) => e.textContent === text) ?? null
        const tick = (now: number) => {
          const wrapper = document.querySelector('.app-main:not(.app-main--side) .page-view-options')
          const r = wrapper?.getBoundingClientRect()
          frames.push({ t: now - start, h: r?.height ?? 0, rowTop: row()?.getBoundingClientRect().top ?? NaN, wrapperBottom: r?.bottom ?? NaN })
          if (now - start < duration) requestAnimationFrame(tick)
          else resolve(frames)
        }
        requestAnimationFrame(tick)
      }),
    [rowText, ms] as const,
  )
}

/** Time from the first frame above 0 to the first frame at the final height; the growth never falls; the gap stays put. */
function grow(frames: Frame[]): { ms: number; final: number; longestFrame: number } {
  const open = frames.filter((f) => f.h > 0)
  const final = present(open[open.length - 1]).h
  let prev = 0
  for (const f of open) {
    expect(f.h, 'the height never falls while it opens').toBeGreaterThanOrEqual(prev - 0.5)
    prev = f.h
  }
  const first = present(open[0])
  const done = present(open.find((f) => f.h >= final - 0.5))
  const gaps = open.map((f) => f.rowTop - f.wrapperBottom)
  expect(Math.max(...gaps) - Math.min(...gaps), 'the first row stays a fixed distance under the card').toBeLessThanOrEqual(1)
  return { ms: done.t - first.t, final, longestFrame: longest(frames) }
}

function shrink(frames: Frame[]): void {
  const shut = frames.filter((f) => f.h > 0)
  let prev = Infinity
  for (const f of shut) {
    expect(f.h, 'the height never rises while it closes').toBeLessThanOrEqual(prev + 0.5)
    prev = f.h
  }
  const gaps = shut.map((f) => f.rowTop - f.wrapperBottom)
  expect(Math.max(...gaps) - Math.min(...gaps), 'the first row stays a fixed distance under the card').toBeLessThanOrEqual(1)
  expect(present(frames[frames.length - 1]).h, 'shut at the end').toBe(0)
}

function longest(frames: Frame[]): number {
  let worst = 0
  for (let i = 1; i < frames.length; i++) worst = Math.max(worst, present(frames[i]).t - present(frames[i - 1]).t)
  return worst
}

const logged: string[] = []

test.describe('the page View options in line', () => {
  test.afterAll(() => {
    for (const line of logged) console.log(line)
  })

  test('the View button opens the options in line, pressed, and closes them', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      await expect(page.locator(FLOATING)).toHaveCount(0)
      const card = page.locator(CARD)
      expect(await top(card)).toBeGreaterThanOrEqual((await bottom(page.locator(WRAPPER))) - 0.5)
      expect(await top(editorWithText(page, 'Post a parcel'))).toBeGreaterThanOrEqual((await bottom(card)) - 0.5)
      const button = page.locator(BUTTON)
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await expect(button).toHaveClass(/btn--pressed/)
      await expect(button).toHaveAttribute('aria-controls', present(await card.getAttribute('id')))
      await button.click()
      await expect(card).toHaveCount(0)
      await expect(button).not.toHaveClass(/btn--pressed/)
    } finally {
      await ws.close()
    }
  })

  test('on a page with Properties the options open under the title, above the Properties', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Soup')
      await openByButton(page)
      const wrapper = await bottom(page.locator(WRAPPER))
      const card = page.locator(CARD)
      const properties = page.locator(`${MAIN} .block-properties-item`)
      await expect(properties).toBeVisible()
      const chipLine = page.locator(`${MAIN} .hoist-title-view`)
      expect(await top(card)).toBeGreaterThanOrEqual(wrapper - 0.5)
      expect(await top(properties)).toBeGreaterThanOrEqual((await bottom(card)) - 0.5)
      expect(await top(chipLine)).toBeGreaterThanOrEqual((await bottom(properties)) - 0.5)
      expect(await top(editorWithText(page, 'Step 1'))).toBeGreaterThanOrEqual((await bottom(chipLine)) - 0.5)
    } finally {
      await ws.close()
    }
  })

  test('the card stands where the chip line stands under the same title, in both themes', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      await choose(page.locator(CARD).locator('[aria-label="Sort by"]'), 'Text')
      await page.locator(BUTTON).click()
      await expect(page.locator(CARD)).toHaveCount(0)
      const chipLine = page.locator(`${MAIN} .hoist-title-view`)
      await expect(chipLine).toBeVisible()
      for (const theme of ['light', 'dark'] as const) {
        await setTheme(page, theme)
        await page.waitForTimeout(300)
        const chipTop = await top(chipLine)
        await openByButton(page)
        const cardTop = await top(page.locator(CARD))
        logged.push(`card top ${cardTop.toFixed(2)} vs chip line top ${chipTop.toFixed(2)} (${theme})`)
        expect(Math.abs(cardTop - chipTop)).toBeLessThanOrEqual(0.5)
        await page.locator(BUTTON).click()
        await expect(page.locator(CARD)).toHaveCount(0)
      }
    } finally {
      await ws.close()
    }
  })

  test('they stay open while rows are clicked, and the rows re-sort under them', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      await choose(page.locator(CARD).locator('[aria-label="Sort by"]'), 'Text')
      await page.waitForTimeout(400)
      await editorWithText(page, 'Call the plumber').click()
      await expect(page.locator(CARD)).toBeVisible()
      await editorWithText(page, 'Post a parcel').click()
      await expect(page.locator(CARD)).toBeVisible()
      const ys = [
        await top(editorWithText(page, 'Buy stamps')),
        await top(editorWithText(page, 'Call the plumber')),
        await top(editorWithText(page, 'Post a parcel')),
      ]
      expect(ys[0]).toBeLessThan(present(ys[1]))
      expect(ys[1]).toBeLessThan(present(ys[2]))
    } finally {
      await ws.close()
    }
  })

  test('Esc leaves a row first, and the next Esc closes the options; the key opens them with focus inside', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      await editorWithText(page, 'Post a parcel').click()
      await page.keyboard.press('Escape')
      expect(await page.evaluate(() => document.activeElement?.classList.contains('block-editor-input') === true)).toBe(false)
      await expect(page.locator(CARD)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)

      const button = page.locator(BUTTON)
      await button.focus()
      await page.keyboard.press('Enter')
      const sort = page.locator(CARD).locator('[aria-label="Sort by"]')
      await expect(sort).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)
      await expect(button).toBeFocused()
    } finally {
      await ws.close()
    }
  })

  test("the view's chip opens the same options, and brings them into view", async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Soup')
      const chip = page.locator(`${MAIN} .hoist-title-view .view-chip`)
      await chip.click()
      await expect(page.locator(CARD)).toBeVisible()
      await expect(chip).toHaveAttribute('aria-expanded', 'true')
      await expect(page.locator(BUTTON)).toHaveClass(/btn--pressed/)
      await chip.click()
      await expect(page.locator(CARD)).toHaveCount(0)
      await expect(page.locator(BUTTON)).not.toHaveClass(/btn--pressed/)
      await page.waitForTimeout(400)

      // The title scrolled out above, the chip still in view.
      const reach = await page.evaluate(() => {
        const main = document.querySelector('.app-main:not(.app-main--side)')
        const wrapper = document.querySelector('.app-main:not(.app-main--side) .hoist-title-wrapper')
        if (main === null || wrapper === null) throw new Error('no page')
        main.scrollTop += wrapper.getBoundingClientRect().bottom - main.getBoundingClientRect().top + 2
        return main.scrollTop
      })
      await page.waitForTimeout(300)
      const scroller = await box(page.locator(MAIN))
      const chipBox = await box(chip)
      expect(chipBox.y, 'the chip is in view').toBeGreaterThanOrEqual(scroller.y)
      logged.push(`chip scroll: page scrolled to ${reach.toFixed(0)}px, chip at ${(chipBox.y - scroller.y).toFixed(0)}px below the scroller's top`)
      await page.mouse.click(chipBox.x + chipBox.width / 2, chipBox.y + chipBox.height / 2)
      await expect(page.locator(CARD)).toBeVisible()
      await expect.poll(() => page.evaluate(() => document.querySelector('.app-main:not(.app-main--side)')?.scrollTop ?? -1), { timeout: 400 }).toBe(0)
      const card = await box(page.locator(CARD))
      const after = await box(page.locator(MAIN))
      expect(card.y).toBeGreaterThanOrEqual(after.y - 0.5)
      expect(card.y + card.height).toBeLessThanOrEqual(after.y + after.height)
    } finally {
      await ws.close()
    }
  })

  test('leaving the page closes them, with no exit', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      await page.keyboard.press('ControlOrMeta+[')
      await expect(page.locator(`${MAIN} .section-title`)).toHaveText('Notebook')
      await expect(page.locator(`${MAIN} .page-view-options`)).toHaveCount(0, { timeout: 100 })
      await rowWithText(page, 'Errands').locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Errands'])
      await expect(page.locator(`${MAIN} .page-view-options`)).toHaveCount(0)
      await openByButton(page)
      await rowWithText(page, 'Post a parcel').locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Post a parcel'])
      await expect(page.locator(`${MAIN} .page-view-options`)).toHaveCount(0, { timeout: 100 })
    } finally {
      await ws.close()
    }
  })

  test("a row's chip and menu keep the floating panel", async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await toNotebook(page)
      await rowOf(page, PANTRY).locator('.outline-item-bullet').first().click()
      const chip = page.locator(`.outline-item:has(> .outline-item-row[data-row-block-id="${PANTRY}"]) > .outline-item-children .row-view .view-chip`)
      await chip.click()
      await expect(page.locator(FLOATING)).toBeVisible()
      await expect(page.locator(`${MAIN} .page-view-options`)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.locator(FLOATING)).toHaveCount(0)
      await editorWithText(page, 'Pantry').click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
      await expect(page.locator(FLOATING)).toBeVisible()
      await expect(page.locator(`${MAIN} .page-view-options`)).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.locator(FLOATING)).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test("the title's menu View… opens them and focuses the first control, on a page and on a day", async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await page.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
      await expect(page.locator(CARD)).toBeVisible()
      await expect(page.locator(CARD).locator('[aria-label="Sort by"]')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)

      await gotoSection(page, 'Calendar')
      const title = page.locator(`${MAIN} .section-title`)
      await expect(page.locator(`${MAIN} .section-title-wrapper .today-marker`)).toBeVisible()
      await title.click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
      await expect(page.locator(CARD)).toBeVisible()
      await expect(page.locator(FLOATING)).toHaveCount(0)
      expect(await top(page.locator(CARD))).toBeGreaterThanOrEqual((await bottom(page.locator(`${MAIN} .section-title-wrapper`))) - 0.5)
    } finally {
      await ws.close()
    }
  })

  test('a section title opens them, and the Library keeps them open while its filter changes', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await toNotebook(page)
      await page.locator(`${MAIN} .section-title-wrapper`).hover()
      await page.locator(`${MAIN} .section-title-wrapper .page-view-button`).click()
      await expect(page.locator(CARD)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)

      await gotoSection(page, 'Library')
      await page.locator(`${MAIN} .section-title-wrapper`).hover()
      await page.locator(`${MAIN} .section-title-wrapper .page-view-button`).click()
      await expect(page.locator(CARD)).toBeVisible()
      await page
        .locator(CARD)
        .getByRole('radio', { name: /^Orphans/ })
        .click()
      await expect(page.locator(`${MAIN} .hoist-title-view .view-chip`)).toHaveText('Orphans')
      await expect(page.locator(CARD)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('the grow and the shrink: one tween, no jump, pushing the rows; on a 400-row page no long frame', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await page.locator(WRAPPER).hover()
      let rec = record(page, 'Post a parcel', 700)
      await page.locator(BUTTON).click()
      const opened = grow(await rec)
      logged.push(`grow on Errands: ${opened.ms.toFixed(0)} ms to ${opened.final.toFixed(1)} px, longest frame ${opened.longestFrame.toFixed(1)} ms`)
      expect(opened.ms).toBeLessThanOrEqual(260)
      await page.waitForTimeout(300)
      rec = record(page, 'Post a parcel', 700)
      await page.locator(BUTTON).click()
      const closing = await rec
      shrink(closing)
      logged.push(`shrink on Errands: longest frame ${longest(closing).toFixed(1)} ms`)

      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForTimeout(200)
      rec = record(page, 'Post a parcel', 700)
      await page.locator(BUTTON).click()
      const reduced = grow(await rec)
      logged.push(`grow, reduced motion: ${reduced.ms.toFixed(0)} ms`)
      expect(reduced.ms).toBeLessThanOrEqual(180)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.locator(BUTTON).click()
      await page.waitForTimeout(400)

      await hoist(page, 'A long list')
      await page.locator(WRAPPER).hover()
      rec = record(page, 'Row 1', 700)
      await page.locator(BUTTON).click()
      const longOpen = await rec
      const grown = grow(longOpen)
      logged.push(`grow on the 400-row page: ${grown.ms.toFixed(0)} ms, longest frame ${grown.longestFrame.toFixed(1)} ms`)
      expect(grown.longestFrame, 'no frame over 50 ms while it grows').toBeLessThanOrEqual(50)
      await page.waitForTimeout(300)
      rec = record(page, 'Row 1', 700)
      await page.locator(BUTTON).click()
      const longShut = await rec
      shrink(longShut)
      logged.push(`shrink on the 400-row page: longest frame ${longest(longShut).toFixed(1)} ms`)
      expect(longest(longShut), 'no frame over 50 ms while it shrinks').toBeLessThanOrEqual(50)
    } finally {
      await ws.close()
    }
  })

  test('a windowed page keeps its offsets with the card open and closed', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'A long list')
      const firstBefore = await top(editorWithText(page, 'Row 1'))
      await openByButton(page)
      const contiguous = async (when: string) => {
        const tops = await page.evaluate(() =>
          [...document.querySelectorAll('.app-main:not(.app-main--side) .outline-item-row[data-row-key]')]
            .map((r) => r.getBoundingClientRect())
            .filter((r) => r.height > 0)
            .map((r) => [r.top, r.bottom] as const)
            .sort((a, b) => a[0] - b[0]),
        )
        expect(tops.length, `${when}: rows are mounted`).toBeGreaterThan(5)
        for (let i = 1; i < tops.length; i++) {
          const gap = present(tops[i])[0] - present(tops[i - 1])[1]
          expect(gap, `${when}: row ${String(i)} against the one above`).toBeGreaterThanOrEqual(-0.5)
          expect(gap, `${when}: row ${String(i)} against the one above`).toBeLessThanOrEqual(2)
        }
      }
      await contiguous('open, at the top')
      // The window's rows are measured as they mount, so the first jump to the
      // end lands short of a page that has grown since (the same with the card
      // closed, measured 2026-12-09): a second one, as a person's next scroll, ends it.
      for (let i = 0; i < 2; i++) {
        await page.evaluate(() => {
          const main = document.querySelector('.app-main:not(.app-main--side)')
          if (main !== null) main.scrollTop = main.scrollHeight
        })
        await page.waitForTimeout(400)
      }
      const last = editorWithText(page, 'Row 400')
      await expect(last).toBeVisible()
      const scroller = await box(page.locator(MAIN))
      expect(await bottom(last)).toBeLessThanOrEqual(scroller.y + scroller.height + 0.5)
      await contiguous('open, at the bottom')
      await page.evaluate(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
      })
      await page.keyboard.press('Escape')
      await expect(page.locator(CARD)).toHaveCount(0)
      await page.waitForTimeout(400)
      await expect(last).toBeVisible()
      await contiguous('closed, at the bottom')
      await page.evaluate(() => {
        const main = document.querySelector('.app-main:not(.app-main--side)')
        if (main !== null) main.scrollTop = 0
      })
      await page.waitForTimeout(400)
      const firstAfter = await top(editorWithText(page, 'Row 1'))
      logged.push(`400-row page: first row ${firstBefore.toFixed(2)} before, ${firstAfter.toFixed(2)} after`)
      expect(Math.abs(firstAfter - firstBefore)).toBeLessThanOrEqual(0.5)
    } finally {
      await ws.close()
    }
  })

  test('the rows return to their place after the card closes', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      const names = ['Post a parcel', 'Buy stamps', 'Call the plumber']
      const read = async () => Promise.all(names.map((n) => top(editorWithText(page, n))))
      const before = await read()
      await openByButton(page)
      const open = await read()
      const shift = present(open[0]) - present(before[0])
      expect(shift).toBeGreaterThan(20)
      open.forEach((y, i) => {
        expect(Math.abs(y - present(before[i]) - shift)).toBeLessThanOrEqual(1)
      })
      await page.locator(BUTTON).click()
      await page.waitForTimeout(400)
      const after = await read()
      after.forEach((y, i) => {
        expect(Math.abs(y - present(before[i]))).toBeLessThanOrEqual(0.5)
      })
      logged.push(`Errands rows moved ${shift.toFixed(1)} px for the card, and returned within 0.5 px`)
    } finally {
      await ws.close()
    }
  })

  test('a theme change while open keeps the card open and the button pressed', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await hoist(page, 'Errands')
      await openByButton(page)
      for (const theme of ['dark', 'light'] as const) {
        await setTheme(page, theme)
        await expect(page.locator(CARD)).toBeVisible()
        await expect(page.locator(BUTTON)).toHaveClass(/btn--pressed/)
      }
    } finally {
      await ws.close()
    }
  })
})
