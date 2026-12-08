// The thread to the active row (TASKS.md, Outliner, the answers of
// 2026-10-08 and 13; design-system D90): from each ancestor's bullet down
// its guide to the child on the path, curving into that child's bullet,
// in the accent; nothing for a row selection or with focus elsewhere.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { inkIn } from './ink.js'
import { present } from '@aleph/shared'
import { editorWithText } from './rows.js'

const STAMP = '[2026-10-14 Tue 09:00]'
const d = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `ap000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ORG = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Projects
${d(id(1))}**** Alpha
${d(id(2))}**** Beta
${d(id(3))}***** One
${d(id(4))}***** Two
${d(id(5))}**** Gamma
${d(id(6))}*** Elsewhere
${d(id(7))}`

const item = (page: Page, text: string) => page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row', { has: editorWithText(page, text) }) }).first()

/** The thread's parts under a row: down from its bullet (`row`), and to the child on the path (`list`), with the list's height. */
async function thread(page: Page, text: string) {
  return item(page, text).evaluate((el) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const row = inPage(el.querySelector(':scope > .outline-item-row'))
    const list = el.querySelector(':scope > .outline-item-children')
    const after = (e: Element | null) => (e === null ? null : getComputedStyle(e, '::after'))
    const r = inPage(after(row))
    const l = after(list)
    return {
      row: r.content !== 'none',
      list: l !== null && l.content !== 'none' ? Math.round(parseFloat(l.height)) : null,
      color: l !== null && l.content !== 'none' ? l.borderLeftColor : r.backgroundColor,
    }
  })
}

test('the thread runs from each ancestor down to the active row, and goes with focus', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    for (const t of ['Projects', 'Beta']) {
      await item(page, t).locator('.outline-item-bullet').first().click()
      await expect(item(page, t).locator('.outline-item-children').first()).toBeVisible()
    }
    await editorWithText(page, 'Two').click()
    const accent = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--accent)'
      document.body.appendChild(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    })
    const projects = await thread(page, 'Projects')
    const beta = await thread(page, 'Beta')
    expect(projects.row && beta.row).toBe(true)
    // Projects' list reaches Beta's bullet, past Alpha; Beta's reaches Two's, past One.
    expect(projects.list).toBeGreaterThan(30)
    expect(beta.list).toBeGreaterThan(30)
    expect(projects.color).toBe(accent)
    // Off the path: Alpha holds nothing, and Two has no list.
    expect((await thread(page, 'Alpha')).row).toBe(false)

    // Gamma: one level, Beta's thread gone.
    await editorWithText(page, 'Gamma').click()
    expect((await thread(page, 'Beta')).row).toBe(false)
    expect((await thread(page, 'Beta')).list).toBeNull()
    expect((await thread(page, 'Projects')).list).toBeGreaterThan(60)

    // A selection of rows shows none; nor does a top-level row.
    await editorWithText(page, 'One').click()
    await page.keyboard.press('Shift+ArrowDown')
    await page.keyboard.press('Shift+ArrowDown')
    await expect(page.locator('.outline-item-row.is-selected')).not.toHaveCount(0)
    expect(await thread(page, 'Projects')).toMatchObject({ row: false, list: null })
    await page.keyboard.press('Escape')
    await editorWithText(page, 'Elsewhere').click()
    expect(await thread(page, 'Projects')).toMatchObject({ row: false, list: null })
  } finally {
    await ws.close()
  }
})

/**
 * The ink of a list's guide below `text`'s bullet, at the guide's column:
 * null when nothing draws there.
 */
async function guideBelow(page: Page, list: string, text: string) {
  const box = present(await item(page, list).locator(':scope > .outline-item-children').boundingBox())
  const bullet = present(await item(page, text).locator('.outline-item-bullet').first().boundingBox())
  const from = bullet.y + bullet.height / 2 + 2
  // The guide is faint: a few levels from the ground in either theme.
  return inkIn(page, { x: box.x + 7, y: from, width: 5, height: box.y + box.height - from }, 12)
}

// With the caret in a list's last row, the guide ends at the thread's curve:
// no grey stub below it (the Inbox, 2026-11-14), in either theme. Off the
// last row, the guide runs on to the list's bottom.
for (const theme of ['light', 'dark'] as const) {
  test(`the guide ends at the thread's curve into a list's last row, ${theme}`, async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await gotoSection(page, 'Notebook')
      for (const t of ['Projects', 'Beta']) {
        await item(page, t).locator('.outline-item-bullet').first().click()
        await expect(item(page, t).locator('.outline-item-children').first()).toBeVisible()
      }
      await editorWithText(page, 'Two').click()
      await page.waitForTimeout(400)
      expect(await guideBelow(page, 'Beta', 'Two')).toBeNull()
      // One, above the last row: the guide runs on past One's bullet, beside Two.
      await editorWithText(page, 'One').click()
      await page.waitForTimeout(400)
      const below = await guideBelow(page, 'Beta', 'One')
      expect(below).not.toBeNull()
      const list = present(await item(page, 'Beta').locator(':scope > .outline-item-children').boundingBox())
      expect(present(below).bottom).toBeGreaterThan(list.y + list.height - 2)
      // Gamma, last under Projects, a level up: Projects' guide ends at its curve.
      await editorWithText(page, 'Gamma').click()
      await page.waitForTimeout(400)
      expect(await guideBelow(page, 'Projects', 'Gamma')).toBeNull()
      // Focus gone: the guide is back whole, at once.
      await editorWithText(page, 'Elsewhere').click()
      await page.waitForTimeout(50)
      expect(await guideBelow(page, 'Projects', 'Gamma')).not.toBeNull()
    } finally {
      await ws.close()
    }
  })
}

// A row's travel (a Tab, a move) is a transform the thread's anchor doesn't
// follow: the thread to it ended where the row would land, through its
// bullet on its way (a row indented under its sibling). It waits for the row
// to land, then fades in.
const TRAVEL = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Inbox
${d(id(11))}**** An older row
${d(id(12))}**** Another
${d(id(13))}*** Weekly summary
${d(id(14))}*** After it
${d(id(15))}`

for (const keys of [['Tab'], ['Tab', 'Tab']]) {
  test(`the thread to a row on its way waits for it to land: ${keys.join(', ')}`, async () => {
    const ws = await launchWith(TRAVEL)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editorWithText(page, 'Weekly summary').click()
      await page.waitForTimeout(300)
      // Each frame: the thread's last part, and how far the row is drawn
      // from where the layout puts it, where the thread ends.
      const sampling = page.evaluate(() => new Promise<Array<{ opacity: number; off: number }>>((resolve) => {
        const out: Array<{ opacity: number; off: number }> = []
        const start = performance.now()
        const step = () => {
          const row = [...document.querySelectorAll('.outline-item')].find((el) =>
            el.querySelector(':scope > .outline-item-row .block-editor-input')?.textContent?.startsWith('Weekly summary'))
          const list = row?.parentElement?.closest('.outline-item-children')
          if (row !== undefined && list !== null && list !== undefined) {
            let shift = 0
            for (let el: Element | null = row; el !== null; el = el.parentElement) {
              const t = getComputedStyle(el).transform
              if (t !== 'none') shift += new DOMMatrixReadOnly(t).m42
            }
            out.push({ opacity: parseFloat(getComputedStyle(list, '::after').opacity), off: Math.abs(shift) })
          }
          if (performance.now() - start < 700) requestAnimationFrame(step)
          else resolve(out)
        }
        requestAnimationFrame(step)
      }))
      for (const key of keys) {
        await page.keyboard.press(key)
        await page.waitForTimeout(50)
      }
      const frames = await sampling
      expect(frames.some((f) => f.off > 20)).toBe(true)
      expect(frames.filter((f) => f.opacity > 0.05 && f.off > 1)).toEqual([])
      expect(frames.at(-1)).toEqual({ opacity: 1, off: 0 })
    } finally {
      await ws.close()
    }
  })
}

// The answer, 2026-11-13: the thread fades in over `quick` whenever it
// lands under another parent, by a click or by the arrows alike (↓ past a
// list's last row into the next list included); within one list it stays
// put, ↑ and ↓ and a click on a sibling. Focus passes through no row between
// two editors, so a thread drawn from focus alone was made again at every
// step: under a held ↓ a fade would flicker (useActivePath).
test('the thread fades in under a new parent, and stays put within a list', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    for (const t of ['Projects', 'Beta']) {
      await item(page, t).locator('.outline-item-bullet').first().click()
      await expect(item(page, t).locator('.outline-item-children').first()).toBeVisible()
    }
    await editorWithText(page, 'Alpha').click()
    await page.waitForTimeout(400)
    // Each frame: the opacity of Projects' list's thread and of Beta's.
    const sampling = page.evaluate(() => new Promise<Array<{ projects: number | null; beta: number | null; at: string }>>((resolve) => {
      const listOf = (text: string) => [...document.querySelectorAll('.outline-item')].find((el) =>
        el.querySelector(':scope > .outline-item-row .block-editor-input')?.textContent === text)?.querySelector(':scope > .outline-item-children') ?? null
      const opacity = (el: Element | null) => {
        if (el === null) return null
        const s = getComputedStyle(el, '::after')
        return s.content === 'none' ? null : parseFloat(s.opacity)
      }
      const out: Array<{ projects: number | null; beta: number | null; at: string }> = []
      const start = performance.now()
      const step = () => {
        out.push({ projects: opacity(listOf('Projects')), beta: opacity(listOf('Beta')), at: (document.activeElement?.textContent ?? '').slice(0, 10) })
        if (performance.now() - start < 1600) requestAnimationFrame(step)
        else resolve(out)
      }
      requestAnimationFrame(step)
    }))
    await page.keyboard.press('ArrowDown') // Alpha → Beta, within Projects' list
    await page.waitForTimeout(250)
    await page.keyboard.press('ArrowDown') // Beta → One, into Beta's list
    await page.waitForTimeout(500)
    await page.keyboard.press('ArrowDown') // One → Two, within Beta's list
    await page.waitForTimeout(250)
    await page.keyboard.press('ArrowUp') // Two → One
    const frames = await sampling
    // Projects' list held the path all along: drawn whole in every frame.
    expect(frames.filter((f) => f.projects !== 1), JSON.stringify(frames)).toEqual([])
    // Beta's: none until the path arrived, then a fade, then whole to the end.
    const first = frames.findIndex((f) => f.beta !== null)
    expect(first).toBeGreaterThan(0)
    expect(frames.slice(0, first).every((f) => f.at !== 'One' && f.at !== 'Two')).toBe(true)
    const drawn = frames.slice(first).map((f) => f.beta)
    expect(drawn.every((o) => o !== null)).toBe(true)
    expect(present(drawn[0])).toBeLessThan(0.9)
    const whole = drawn.findIndex((o) => o === 1)
    expect(whole).toBeGreaterThan(0)
    expect(drawn.slice(whole).every((o) => o === 1), JSON.stringify(drawn)).toBe(true)
  } finally {
    await ws.close()
  }
})
