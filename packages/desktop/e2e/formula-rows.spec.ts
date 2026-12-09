// Formula rows, the gesture (FX2 step 7, docs/plans/fx2-formula-rows.md 2.5),
// in the packaged app.
//
// `=` typed alone on an empty row makes it a formula at the key, in one call:
// the row's kind and its text change as one write, and the file says
// `:KIND: formula`. The formula is kept in capitals in the file and edited as
// typed. Backspace on its `=` alone makes the row plain again, one undo step,
// and Cmd+Z makes the formula again. Enter anywhere in a formula makes a plain
// row below it and leaves it whole; a merge that would join a text to it rings.
// `/` and `#` are characters in a formula. Step 10 adds how the row looks.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, invokedCalls, launchWith, tapInvokes, workspaceText, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const TOTAL = 'f2000000-0000-4000-a000-000000000004'

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** 12.40
${drawer('f2000000-0000-4000-a000-000000000001')}*** 8.15
${drawer('f2000000-0000-4000-a000-000000000002')}*** 23.00
${drawer('f2000000-0000-4000-a000-000000000003')}*** Total =SUM(ABOVE)
${drawer(TOTAL, ':KIND: formula\n')}*** after the total
${drawer('f2000000-0000-4000-a000-000000000005')}`

/** The workspace's text without the drawers' own lines. */
const file = (dir: string) =>
  workspaceText(dir)
    .split('\n')
    .filter((l) => !/^:(ID|CREATED|UPDATED|PROPERTIES|END):/.test(l))
    .join('\n')

const exactly = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\u200B?$`)
const editor = (page: Page, text: string) => page.locator('.app-main .block-editor-input', { hasText: exactly(text) }).first()
/** The focused editor's text. */
const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement).textContent)
/** Every row's text on Home, in order. */
const rows = (page: Page) => page.locator('.app-main .outline-item-row[data-placement-id] .block-editor-input').allTextContents()

async function withTree(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** How long after `key` a row rang, in ms; null when none rang within a second. Kept on the body's data, read back after. */
async function rangAfter(page: Page, key: string): Promise<number | null> {
  await page.evaluate((name) => {
    const mark = document.body.dataset
    delete mark.rang
    let pressed = 0
    const watch = new MutationObserver(() => {
      if (mark.rang === undefined && document.querySelector('.app-main .outline-item-row[data-bell]') !== null) mark.rang = String(performance.now() - pressed)
    })
    watch.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-bell'] })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== name) return
      document.removeEventListener('keydown', onKey, true)
      pressed = performance.now()
    }
    document.addEventListener('keydown', onKey, true)
    setTimeout(() => {
      watch.disconnect()
    }, 1500)
  }, key)
  await page.keyboard.press(key)
  await page.waitForTimeout(1000)
  const rang = await page.evaluate(() => document.body.dataset.rang)
  return rang === undefined ? null : Number(rang)
}

test('= on an empty line makes a formula at the key, kept in capitals; Backspace on = makes it plain, and undo makes it again', async () => {
  await withTree(async (page, ws) => {
    await editor(page, 'after the total').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe('')
    await tapInvokes(ws.app, 'made', { record: ['apply_outline_edit', 'set_block_kind', 'update_block'] })
    await page.keyboard.type('=')
    // One call: the row's kind and its text, written together.
    await expect.poll(async () => (await invokedCalls(ws.app, 'made')).map((c) => c.channel)).toEqual(['apply_outline_edit'])
    expect(await focusedText(page)).toBe('=')
    await expect.poll(() => file(ws.dir)).toContain('*** after the total\n*** =\n:KIND: formula\n')

    // Edited as typed; the file keeps it in capitals.
    await page.keyboard.type('sum(above)')
    await expect.poll(() => file(ws.dir)).toContain('*** =SUM(ABOVE)\n:KIND: formula\n')
    expect(await focusedText(page)).toBe('=sum(above)')

    for (const _ of 'sum(above)') await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('=')
    await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('')
    await expect.poll(() => file(ws.dir).match(/:KIND: formula/g)?.length ?? 0).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir)).toContain('*** after the total\n*** =\n:KIND: formula\n')
    await expect.poll(() => rows(page)).toEqual(['12.40', '8.15', '23.00', 'Total =SUM(ABOVE)', 'after the total', '='])
  })
})

test('Enter in a formula makes a plain row below and leaves it whole; Backspace at the start of that row rings and joins nothing', async () => {
  await withTree(async (page, ws) => {
    await editor(page, 'Total =SUM(ABOVE)').click()
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect.poll(() => rows(page)).toEqual(['12.40', '8.15', '23.00', 'Total =SUM(ABOVE)', '', 'after the total'])
    expect(await focusedText(page)).toBe('')
    await page.keyboard.type('note')
    await expect.poll(() => file(ws.dir)).toContain('*** Total =SUM(ABOVE)\n:KIND: formula\n*** note\n')

    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    // At the key: the bell in the first frames, no call to the main process first.
    const rang = await rangAfter(page, 'Backspace')
    test.info().annotations.push({ type: 'bell after Backspace, ms', description: String(rang) })
    expect(rang).toBeLessThan(50)
    await page.waitForTimeout(600)
    expect(await rows(page)).toEqual(['12.40', '8.15', '23.00', 'Total =SUM(ABOVE)', 'note', 'after the total'])
    expect(file(ws.dir)).toContain('*** Total =SUM(ABOVE)\n:KIND: formula\n*** note\n')
  })
})

test('in a formula / and # are characters, and @ after an operator opens the mention list', async () => {
  await withTree(async (page) => {
    await editor(page, 'Total =SUM(ABOVE)').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' /2 #')
    await page.waitForTimeout(300)
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    expect(await focusedText(page)).toBe('Total =SUM(ABOVE) /2 #')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('*@8.1')
    await expect(page.locator('.mention-autocomplete').first()).toBeVisible()
  })
})
