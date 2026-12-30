// A formula slow to work out, while a number it reads is typed (backlog
// #1713, docs/plans/formula-item-keystroke.md part 2), in the packaged app.
//
// Every formula counts as slow here (`ALEPH_FORMULA_SLOW_MS`), so a small
// page behaves as one with a very long list does. While the number is typed,
// a key every tenth of a second, the formula and the one that reads it keep
// the values they had; about a second after the last key both show the new
// ones, together. A change to a slow formula's own text shows its value at
// once. A quit in the middle of the typing loses nothing: the next launch
// shows the value the file's numbers give.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const id = (n: number) => `f7000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const TAKINGS = id(1)
const FIRST = id(2)
const TOTAL = id(5)
const TWICE = id(6)
const FORMULA = ':KIND: formula\n'

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Takings
${drawer(TAKINGS)}**** 1
${drawer(FIRST)}**** 2
${drawer(id(3))}**** 3
${drawer(id(4))}*** Total =SUM(SORT([[id:${TAKINGS}][Takings]]))
${drawer(TOTAL, FORMULA)}*** Twice =[[id:${TOTAL}][Total]]*2
${drawer(TWICE, FORMULA)}`

const row = (page: Page, block: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${block}"]`).first()
const rest = (page: Page, block: string) => row(page, block).locator('.formula-rest')

/** The value each formula shows at rest, its name left out. */
const shown = async (page: Page) =>
  (await Promise.all([TOTAL, TWICE].map((f) => rest(page, f).textContent()))).map((text) => text?.replace(/[^0-9]/g, '') ?? '')

/** The first number, its caret at its end, after a first change that times the formulas: a list read for the first time says nothing of the next evaluation. */
async function typeIn(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await expect.poll(() => shown(page)).toEqual(['6', '12'])
  // The numbers wait under their fold.
  await row(page, TAKINGS).hover()
  await row(page, TAKINGS).locator('.outline-item-toggle').click()
  await row(page, FIRST).locator('.block-editor-input').click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  await page.keyboard.type('0')
  await expect.poll(() => shown(page)).toEqual(['15', '30'])
}

async function slowly(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(TREE, { env: { ALEPH_FORMULA_SLOW_MS: '-1' } })
  try {
    await typeIn(ws.page)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

test('a slow formula keeps its value while a number it reads is typed, and shows the new one after a pause, with what reads it', async () => {
  await slowly(async (page, ws) => {
    const seen = new Set<string>()
    // 100 becomes 10, 105, 10 …, a key every tenth of a second for two seconds.
    for (let k = 0; k < 10; k++) {
      await page.keyboard.type('5')
      seen.add((await shown(page)).join(' '))
      await page.waitForTimeout(100)
      await page.keyboard.press('Backspace')
      seen.add((await shown(page)).join(' '))
      await page.waitForTimeout(100)
    }
    await page.keyboard.type('7')
    seen.add((await shown(page)).join(' '))
    expect([...seen]).toEqual(['15 30'])
    // The pause: both change, and never one without the other.
    const after: string[] = []
    await expect
      .poll(async () => {
        after.push((await shown(page)).join(' '))
        return after.at(-1)
      })
      .toBe('112 224')
    expect([...new Set(after)].every((s) => s === '15 30' || s === '112 224')).toBe(true)
    await expect.poll(() => workspaceText(ws.dir)).toContain('**** 107\n')
  })
})

test('a slow formula’s own text shows its value at once', async () => {
  await slowly(async (page) => {
    await page.keyboard.type('0')
    await rest(page, TOTAL).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type('+1000')
    // Read before the pause can have come: the number typed above counts in it too.
    await expect(row(page, TOTAL)).toContainText(/1\D?105/, { timeout: 900 })
  })
})

test('a quit before the pause loses nothing: the next launch shows what the numbers give', async () => {
  await slowly(async (page, ws) => {
    await page.keyboard.type('7')
    // Past the row's own write, short of the pause.
    await page.waitForTimeout(700)
    const again = await ws.relaunch()
    await gotoSection(again, 'Notebook')
    await expect.poll(() => shown(again)).toEqual(['112', '224'])
    expect(workspaceText(ws.dir)).toContain('**** 107\n')
  })
})
