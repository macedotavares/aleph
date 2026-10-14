// The thread to the active row (TASKS.md, Outliner, your answers of
// 2026-10-08 and 13; design-system D90): from each ancestor's bullet down
// its guide to the child on the path, curving into that child's bullet,
// in the accent; nothing for a row selection or with focus elsewhere.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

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

const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()
const item = (page: Page, text: string) => page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row', { has: editor(page, text) }) }).first()

/** The thread's parts under a row: down from its bullet (`row`), and to the child on the path (`list`), with the list's height. */
async function thread(page: Page, text: string) {
  return item(page, text).evaluate((el) => {
    const row = el.querySelector(':scope > .outline-item-row')!
    const list = el.querySelector(':scope > .outline-item-children')
    const after = (e: Element | null) => (e === null ? null : getComputedStyle(e, '::after'))
    const r = after(row)!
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
    await gotoSection(page, 'Home')
    for (const t of ['Projects', 'Beta']) {
      await item(page, t).locator('.outline-item-bullet').first().click()
      await expect(item(page, t).locator('.outline-item-children').first()).toBeVisible()
    }
    await editor(page, 'Two').click()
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
    await editor(page, 'Gamma').click()
    expect((await thread(page, 'Beta')).row).toBe(false)
    expect((await thread(page, 'Beta')).list).toBeNull()
    expect((await thread(page, 'Projects')).list).toBeGreaterThan(60)

    // A selection of rows shows none; nor does a top-level row.
    await editor(page, 'One').click()
    await page.keyboard.press('Shift+ArrowDown')
    await page.keyboard.press('Shift+ArrowDown')
    await expect(page.locator('.outline-item-row.is-selected')).not.toHaveCount(0)
    expect(await thread(page, 'Projects')).toMatchObject({ row: false, list: null })
    await page.keyboard.press('Escape')
    await editor(page, 'Elsewhere').click()
    expect(await thread(page, 'Projects')).toMatchObject({ row: false, list: null })
  } finally {
    await ws.close()
  }
})
