// Formula rows, the gesture (FX2 step 7, docs/plans/fx2-formula-rows.md 2.5),
// in the packaged app.
//
// `=` typed alone on an empty row makes it a formula at the key, in one call:
// the row's kind and its text change as one write, and the file says
// `:KIND: formula`. The formula is kept in capitals in the file and edited as
// typed. Backspace on its `=` alone makes the row plain again, one undo step,
// and Cmd+Z makes the formula again. Enter anywhere in a formula makes a plain
// row below it and leaves it whole; a merge that would join a text to it rings.
// `/` and `#` are characters in a formula.
//
// A name and `=` typed at the end of a plain line make a named formula at the
// key, in the same one call (backlog #1511). Undo keeps the text plain with its
// `=`, and Backspace on that `=` makes the row plain.
//
// How the row looks (FX2 step 10, 2.6): at rest a formula shows its name and
// its value, or an error's token and its words, its bullet Fluent's f(x); a click
// shows the formula with its faint result, and each link's value faint after
// it; a number it reads, typed, changes the value; a relaunch keeps it; a comma
// mark reads `12,40` and shows its results and an open editor's text in it.
// The marks beside the text stand on its capitals within 0.75 px, from the
// pixels, and its colours stand off the ground, in both themes.
//
// A formula's page title is its row's text: in the workspace's marks, kept with
// a point, `#` a character, and shown again at a new mark while it is open.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, invokedCalls, launchWith, tapInvokes, workspaceText, type Workspace } from './workspace.js'
import { colourDistance, elementInk, mainColour, pixelsIn, textInk, type Ink, type Rgb } from './ink.js'
import { drawer } from '../test-support/org-headings.js'
import { present } from '@aleph/shared'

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
/** A row on the page, by its block. */
const row = (page: Page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
/** A formula's rest view. */
const rest = (page: Page, id: string) => row(page, id).locator('.formula-rest')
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
    await expect(page.locator('.app-main .outline-item-row:has(.block-editor-input:focus) [data-glyph]')).toHaveAttribute('data-glyph', 'formula')
    await expect.poll(() => file(ws.dir)).toContain('*** after the total\n*** =\n:KIND: formula\n')

    // Edited as typed; the file keeps it in capitals.
    await page.keyboard.type('sum(above)')
    await expect.poll(() => file(ws.dir)).toContain('*** =SUM(ABOVE)\n:KIND: formula\n')
    expect(await focusedText(page)).toBe('=sum(above)')

    for (const _ of 'sum(above)') await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('=')
    await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('')
    await expect(page.locator('.app-main .outline-item-row:has(.block-editor-input:focus) [data-glyph]')).toHaveAttribute('data-glyph', 'dot')
    await expect.poll(() => file(ws.dir).match(/:KIND: formula/g)?.length ?? 0).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir)).toContain('*** after the total\n*** =\n:KIND: formula\n')
    await expect.poll(() => rows(page)).toEqual(['12.40', '8.15', '23.00', 'Total =SUM(ABOVE)', 'after the total', '='])
  })
})

test('Enter in a formula makes a plain row below and leaves it whole; Backspace at the start of that row rings and joins nothing', async () => {
  await withTree(async (page, ws) => {
    await rest(page, TOTAL).click()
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

test('in a formula / and # are characters, and @ after an operator opens the formula picker', async () => {
  await withTree(async (page) => {
    await rest(page, TOTAL).click()
    await page.keyboard.type(' /2 #')
    await page.waitForTimeout(300)
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    expect(await focusedText(page)).toBe('Total =SUM(ABOVE) /2 #')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('*@8.1')
    await expect(page.locator('.formula-picker')).toBeVisible()
    await expect(page.locator('.mention-autocomplete:not(.formula-picker)')).toHaveCount(0)
  })
})

/** The focused row's bullet. */
const focusedGlyph = (page: Page) => page.locator('.app-main .outline-item-row:has(.block-editor-input:focus) [data-glyph]')
/** How many formulas the file holds. */
const formulas = (dir: string) => file(dir).match(/:KIND: formula/g)?.length ?? 0

/** A new plain row after the row reading `after`, the caret in it. */
async function newRowAfterTotal(page: Page, after = 'after the total'): Promise<void> {
  await editor(page, after).click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(() => focusedText(page)).toBe('')
}

test('a name and = typed at the end of a plain line make it a named formula at the key, its name and value at rest', async () => {
  await withTree(async (page, ws) => {
    await newRowAfterTotal(page)
    await page.keyboard.type('Monthly rent ')
    await expect.poll(() => file(ws.dir)).toMatch(/\*\*\* Monthly rent ?\n/)
    await tapInvokes(ws.app, 'named', { record: ['apply_outline_edit', 'set_block_kind', 'update_block'] })
    await page.keyboard.type('=')
    // One call: the row's kind and its text, written together, the text as typed.
    await expect.poll(async () => (await invokedCalls(ws.app, 'named')).map((c) => c.channel)).toEqual(['apply_outline_edit'])
    expect(await focusedText(page)).toBe('Monthly rent =')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'formula')
    await expect.poll(() => file(ws.dir)).toContain('*** Monthly rent =\n:KIND: formula\n')

    await page.keyboard.type('800')
    await page.keyboard.press('Escape')
    const monthly = page.locator('.app-main .formula-rest', { hasText: 'Monthly rent' })
    await expect(monthly).toContainText('800')
    await expect.poll(() => file(ws.dir)).toContain('*** Monthly rent =800\n:KIND: formula\n')

    await monthly.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe('')
    await page.keyboard.type('Isto=20')
    await page.keyboard.press('Escape')
    const isto = page.locator('.app-main .formula-rest', { hasText: 'Isto' })
    await expect(isto).toContainText('20')
    await expect.poll(() => file(ws.dir)).toContain('*** Isto=20\n:KIND: formula\n')
  })
})

test('undo keeps a typed name and = as plain text; Backspace on that = makes the line plain, and undo makes the formula again', async () => {
  await withTree(async (page, ws) => {
    await newRowAfterTotal(page)
    await page.keyboard.type('E=')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'formula')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'dot')
    await expect.poll(() => focusedText(page)).toBe('E=')
    // The caret came back at the end: what is typed follows the `=`, and the line stays text.
    await page.keyboard.type('mc2')
    await expect.poll(() => focusedText(page)).toBe('E=mc2')
    await expect.poll(() => file(ws.dir)).toContain('*** E=mc2\n')
    expect(formulas(ws.dir)).toBe(1)

    await page.keyboard.press('Enter')
    await page.keyboard.type('Rate=')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'formula')
    await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('Rate')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'dot')
    await expect.poll(() => file(ws.dir)).toContain('*** Rate\n')
    expect(formulas(ws.dir)).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir)).toContain('*** Rate=\n:KIND: formula\n')
  })
})

test('a line stays text when what comes before its = is no name, when it is pasted, or on a task', async () => {
  await withTree(async (page, ws) => {
    await newRowAfterTotal(page)
    for (const [i, line] of ['2+2=4', 'Note: x=5', 'tax_rate=1', 'see example.com/?q=1'].entries()) {
      if (i > 0) {
        await page.keyboard.press('Enter')
        await expect.poll(() => focusedText(page)).toBe('')
      }
      await page.keyboard.type(line)
      await expect.poll(() => focusedText(page)).toBe(line)
      await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'dot')
    }

    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe('')
    await ws.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), 'Rent=800')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => focusedText(page)).toBe('Rent=800')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'dot')

    await newRowAfterTotal(page)
    await page.keyboard.type('[] ')
    await page.keyboard.type('Fee=')
    await expect.poll(() => focusedText(page)).toBe('Fee=')
    await expect(page.locator('.app-main .outline-item-row:has(.block-editor-input:focus) [data-glyph="formula"]')).toHaveCount(0)
    await expect.poll(() => formulas(ws.dir)).toBe(1)
  })
})

test('a = typed into a line that already holds its value, at its start or after a name, makes it a formula', async () => {
  await withTree(async (page, ws) => {
    await newRowAfterTotal(page)
    await page.keyboard.type('Isto 20')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'dot')
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.type('=')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'formula')
    await expect.poll(() => file(ws.dir)).toContain('*** Isto =20\n:KIND: formula\n')
    // The picker opens after the `=`: a first Esc closes it, a second leaves the row.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.locator('.app-main .formula-rest', { hasText: 'Isto' })).toContainText('20')

    await newRowAfterTotal(page)
    await page.keyboard.type('5*2')
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.type('=')
    await expect(focusedGlyph(page)).toHaveAttribute('data-glyph', 'formula')
    await expect.poll(() => file(ws.dir)).toContain('*** =5*2\n:KIND: formula\n')
  })
})

const RENT = 'f2000000-0000-4000-a000-000000000011'
const DIV = 'f2000000-0000-4000-a000-000000000012'
const PING = 'f2000000-0000-4000-a000-000000000013'
const PONG = 'f2000000-0000-4000-a000-000000000014'
const SHARE = 'f2000000-0000-4000-a000-000000000015'
const PLAIN = 'f2000000-0000-4000-a000-000000000016'
const FORMULA = ':KIND: formula\n'

/** Formula rows of each look under the numbers they read: invented, as every fixture is. */
const LOOK = (n: [string, string, string]) => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${n[0]}
${drawer('f2000000-0000-4000-a000-000000000001')}*** ${n[1]}
${drawer('f2000000-0000-4000-a000-000000000002')}*** ${n[2]}
${drawer('f2000000-0000-4000-a000-000000000003')}*** Total =SUM(ABOVE)
${drawer(TOTAL, FORMULA)}*** Rent =800
${drawer(RENT, FORMULA)}*** =1/0
${drawer(DIV, FORMULA)}*** Ping =[[id:${PONG}][Pong]]+1
${drawer(PING, FORMULA)}*** Pong =[[id:${PING}][Ping]]+1
${drawer(PONG, FORMULA)}*** Share =12.4*0.5
${drawer(SHARE, FORMULA)}*** a plain line
${drawer(PLAIN)}`

const THEMES = ['light', 'dark'] as const

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

const centre = (ink: Ink) => (ink.top + ink.bottom) / 2

/** How far the ink of `el` stands from the ground it is drawn on, in OKLab: the pixel farthest from the cell's main colour. */
async function standsOff(page: Page, el: ReturnType<Page['locator']>): Promise<number> {
  const box = present(await el.boundingBox())
  const ground: Rgb = await mainColour(page, { x: box.x - 4, y: box.y, width: box.width + 8, height: box.height })
  const px = await pixelsIn(page, box)
  let far = 0
  for (let y = box.y; y < box.y + box.height; y += 1 / px.scale) {
    for (let x = box.x; x < box.x + box.width; x += 1 / px.scale) far = Math.max(far, colourDistance(px.at(x, y), ground))
  }
  return far
}

test('at rest a formula shows its name and value, an error its token and words; a click shows the formula and its result; a number it reads changes it; a relaunch keeps it', async () => {
  const ws = await launchWith(LOOK(['12.40', '8.15', '23.00']))
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(row(page, TOTAL).locator('[data-glyph]')).toHaveAttribute('data-glyph', 'formula')
    await expect(rest(page, TOTAL).locator('.formula-name')).toHaveText('Total')
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('43.55')
    await expect(rest(page, RENT).locator('.formula-name')).toHaveText('Rent')
    await expect(rest(page, RENT).locator('.formula-value')).toHaveText('800')
    await expect(rest(page, DIV).locator('.formula-name')).toHaveCount(0)
    await expect(rest(page, DIV).locator('.formula-error')).toHaveText('#DIV/0!')
    await expect(rest(page, DIV).locator('.formula-error-words')).toHaveText('This formula divides by zero.')
    // Two formulas reading each other: each is the error.
    await expect(rest(page, PING).locator('.formula-error')).toHaveText('#REF!')
    await expect(rest(page, PONG).locator('.formula-error')).toHaveText('#REF!')
    await expect(rest(page, PONG).locator('.formula-error-words')).toHaveText('This formula reads its own value, through the formulas it links.')

    // A click: the formula, its result faint after it (the caret at its end: the test of / and # types there).
    await rest(page, TOTAL).click()
    await expect.poll(() => focusedText(page)).toBe('Total =SUM(ABOVE)')
    await expect(row(page, TOTAL).locator('.formula-result')).toHaveText('→ 43.55')
    await expect(rest(page, TOTAL)).toHaveCount(0)
    // Leaving: at rest again.
    await page.keyboard.press('Escape')
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('43.55')

    // A number it reads, typed: the value follows.
    await page
      .locator('.app-main .block-editor-input', { hasText: exactly('23.00') })
      .first()
      .click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('24.00')
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('44.55')
    await page.keyboard.press('Escape')

    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('44.55')
    await expect(rest(page, RENT).locator('.formula-value')).toHaveText('800')
  } finally {
    await ws.close()
  }
})

/** Invented rows: a formula row on Home, and one inside a row of its own, opened. */
const PARENT = 'f2000000-0000-4000-a000-000000000011'
const NESTED = 'f2000000-0000-4000-a000-000000000012'
const PRESSES = `${TREE}*** a place for rates
${drawer(PARENT)}**** Rate =40
${drawer(NESTED, ':KIND: formula\n')}`

/** Where the caret stands in `id`'s editor: its offset in the text, and whether the editor has the focus. */
const caretIn = (page: Page, id: string) =>
  row(page, id)
    .locator('.block-editor-input')
    .evaluate((el) => {
      const sel = getSelection()
      const anchor = sel?.anchorNode ?? null
      if (sel === null || sel.rangeCount === 0 || anchor === null || !el.contains(anchor)) return null
      const pre = document.createRange()
      pre.selectNodeContents(el)
      pre.setEnd(anchor, sel.anchorOffset)
      return { offset: pre.toString().replace(/\u200B/gu, '').length, focused: document.activeElement === el }
    })

test('a press right of a formula row’s name and value puts the caret at its end, at rest and while editing, nested too (backlog #1574)', async () => {
  const ws = await launchWith(PRESSES)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await row(page, PARENT).locator('.outline-item-bullet').first().click()
    for (const [id, text] of [
      [TOTAL, 'Total =SUM(ABOVE)'],
      [NESTED, 'Rate =40'],
    ] as const) {
      await expect(rest(page, id)).toBeVisible()
      const shown = present(await rest(page, id).boundingBox())
      const cell = present(await row(page, id).locator('.block-title-cell').boundingBox())
      // At rest: just right of the value, and far right in the cell's blank.
      for (const x of [shown.x + shown.width + 3, cell.x + cell.width - 20]) {
        await editor(page, 'after the total').click()
        await page.mouse.click(x, shown.y + shown.height / 2)
        await expect(rest(page, id)).toHaveCount(0)
        expect(await caretIn(page, id)).toEqual({ offset: text.length, focused: true })
      }
      // While editing: the caret moved to the start, a press right of the formula and its result.
      await page.keyboard.press('ControlOrMeta+ArrowLeft')
      expect(await caretIn(page, id)).toEqual({ offset: 0, focused: true })
      await page.mouse.click(cell.x + cell.width - 20, shown.y + shown.height / 2)
      expect(await caretIn(page, id)).toEqual({ offset: text.length, focused: true })
      await page.keyboard.press('Escape')
    }
  } finally {
    await ws.close()
  }
})

test('an @ link to a number row: its value faint after the link while editing, and the result follows it', async () => {
  const ws = await launchWith(LOOK(['12.40', '8.15', '23.00']))
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page
      .locator('.app-main .block-editor-input', { hasText: exactly('a plain line') })
      .first()
      .click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await page.keyboard.type('=')
    await page.keyboard.type('@12.40')
    await expect(page.locator('.formula-picker [role="option"]').first()).toContainText('12.40')
    await page.keyboard.press('Enter')
    await page.keyboard.type('*2')
    const made = page.locator('.app-main .outline-item-row:has(.block-editor-input:focus)')
    await expect(made.locator('.formula-result')).toHaveText('→ 24.8')
    // The value as the formula reads it: 12.4, where the label says 12.40.
    await expect(made.locator('.inline-link')).toHaveAttribute('data-formula-value', '12.4')
    // At rest the value alone.
    await page.keyboard.press('Escape')
    await expect(page.locator('.app-main .formula-rest .formula-value', { hasText: exactly('24.8') })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('a comma decimal mark reads 12,40, and shows results and an open formula in its marks', async () => {
  const ws = await launchWith(LOOK(['12,40', '8,15', '23,00']))
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(rest(page, SHARE).locator('.formula-value')).toHaveText('6.2')
    await page.evaluate(() => window.aleph.setWorkspaceSettings({ numbers: { decimalMark: ',', separator: ';' } }))
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('43,55')
    await expect(rest(page, SHARE).locator('.formula-value')).toHaveText('6,2')
    // The editor mounted before the change shows the formula in the new marks.
    await rest(page, SHARE).click()
    await expect.poll(() => focusedText(page)).toBe('Share =12,4*0,5')
    await expect(row(page, SHARE).locator('.formula-result')).toHaveText('→ 6,2')
    // The file keeps the formula in its one form.
    await page.keyboard.press('Escape')
    expect(file(ws.dir)).toContain('*** Share =12.4*0.5\n:KIND: formula\n')
  } finally {
    await ws.close()
  }
})

test('a formula’s page title, with a comma mark, shows the formula in its marks, keeps what is typed with a point, types # as a character and follows a change of mark', async () => {
  const ws = await launchWith(LOOK(['12,40', '8,15', '23,00']))
  const { page } = ws
  const title = page.locator('.app-main:not(.app-main--side) .hoist-title')
  try {
    await gotoSection(page, 'Notebook')
    await page.evaluate(() => window.aleph.setWorkspaceSettings({ numbers: { decimalMark: ',', separator: ';' } }))
    await expect(rest(page, SHARE).locator('.formula-value')).toHaveText('6,2')
    await row(page, SHARE).locator('.outline-item-bullet').first().dblclick()
    // The title is the formula's text, at rest as while editing (step 10's note), in the workspace's marks.
    await expect(title).toHaveText(exactly('Share =12,4*0,5'))
    await title.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type('+0,25')
    await expect.poll(() => file(ws.dir)).toContain('*** Share =12.4*0.5+0.25\n:KIND: formula\n')
    // `#` starts an error's token in a formula: no tag menu.
    await page.keyboard.type(' #')
    await page.waitForTimeout(300)
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('Share =12,4*0,5+0,25')
    // A point mark while the title is open: its text in the new marks, the file as it was.
    await page.evaluate(() => window.aleph.setWorkspaceSettings({ numbers: { decimalMark: '.', separator: ',' } }))
    await expect.poll(() => focusedText(page)).toBe('Share =12.4*0.5+0.25')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    expect(file(ws.dir)).toContain('*** Share =12.4*0.5+0.25\n:KIND: formula\n')
  } finally {
    await ws.close()
  }
})

test('the bullet, the value and the error stand on the name’s capitals within 0.75 px, and their colours off the ground, in both themes', async () => {
  const ws = await launchWith(LOOK(['12.40', '8.15', '23.00']))
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(rest(page, TOTAL).locator('.formula-value')).toHaveText('43.55')
    for (const theme of THEMES) {
      await setTheme(page, theme)
      const name = await textInk(page, rest(page, TOTAL).locator('.formula-name'), 'T')
      const bullet = await elementInk(page, row(page, TOTAL).locator('[data-glyph] svg'), 0)
      const value = await textInk(page, rest(page, TOTAL).locator('.formula-value'), '43')
      const sign = await textInk(page, rest(page, TOTAL).locator('.formula-sign'), '=')
      const unnamedBullet = await elementInk(page, row(page, DIV).locator('[data-glyph] svg'), 0)
      // The token's I: its # and its / reach past its capitals' box.
      const token = await textInk(page, rest(page, DIV).locator('.formula-error'), 'I')
      const words = await textInk(page, rest(page, DIV).locator('.formula-error-words'), 'T')
      const offsets = {
        'the bullet against the name': centre(bullet) - centre(name),
        'the value against the name': centre(value) - centre(name),
        'the faint = against the name': centre(sign) - centre(name),
        'an unnamed bullet against its token': centre(unnamedBullet) - centre(token),
        'the error’s words against its token': centre(words) - centre(token),
      }
      for (const [what, dy] of Object.entries(offsets)) {
        console.log(`${what}, ${theme}: ${dy.toFixed(2)} px`)
        expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
      }
      const colours: Record<string, number> = {
        'the error’s token': await standsOff(page, rest(page, DIV).locator('.formula-error')),
        'the error’s words': await standsOff(page, rest(page, DIV).locator('.formula-error-words')),
        'the value': await standsOff(page, rest(page, TOTAL).locator('.formula-value')),
        'the faint =': await standsOff(page, rest(page, TOTAL).locator('.formula-sign')),
      }
      await rest(page, TOTAL).click()
      colours['the faint result'] = await standsOff(page, row(page, TOTAL).locator('.formula-result'))
      await page.keyboard.press('Escape')
      for (const [what, d] of Object.entries(colours)) {
        console.log(`${what} off its ground, ${theme}: ${d.toFixed(3)} OKLab`)
        expect(d, `${what} off its ground, ${theme}`).toBeGreaterThanOrEqual(0.07)
      }
    }
  } finally {
    await ws.close()
  }
})

const FOLDED = 'f2000000-0000-4000-a000-000000000021'

test('a folded formula row’s f(x) sits inside its halo with at least 1 px to spare, in both themes', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Rate =12.4*2
${drawer(FOLDED, FORMULA)}**** a child that folds the row
${drawer('f2000000-0000-4000-a000-000000000022')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const bullet = row(page, FOLDED).locator('.outline-item-bullet').first()
    await expect(bullet).toHaveAttribute('data-collapsed', '')
    await expect(rest(page, FOLDED).locator('.formula-value')).toHaveText('24.8')
    await page.mouse.move(2, 2)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      const halo = present(await bullet.locator('.outline-item-bullet-halo').boundingBox())
      const [cx, cy] = [halo.x + halo.width / 2, halo.y + halo.height / 2]
      const px = await pixelsIn(page, { x: halo.x - 3, y: halo.y - 3, width: halo.width + 6, height: halo.height + 6 })
      // The disc's own colour, read near its rim where no ink reaches; the glyph's, its farthest pixel.
      const disc = px.at(cx + 7.4 * Math.SQRT1_2, cy + 7.4 * Math.SQRT1_2)
      const step = 1 / px.scale
      let full = 0
      for (let y = cy - 8; y <= cy + 8; y += step) for (let x = cx - 8; x <= cx + 8; x += step) full = Math.max(full, colourDistance(px.at(x, y), disc))
      // Ink: past a quarter of the glyph's contrast with the disc, so its fringe counts.
      let reach = 0
      for (let y = cy - 8; y <= cy + 8; y += step) {
        for (let x = cx - 8; x <= cx + 8; x += step) {
          if (Math.hypot(x - cx, y - cy) > 7.5 || colourDistance(px.at(x, y), disc) < full / 4) continue
          reach = Math.max(reach, Math.hypot(x - cx, y - cy))
        }
      }
      const margin = halo.width / 2 - reach
      console.log(`the glyph inside its halo, ${theme}: reaches ${reach.toFixed(2)} px of ${(halo.width / 2).toFixed(2)}, margin ${margin.toFixed(2)} px`)
      expect(margin, `the glyph's margin inside the halo, ${theme}`).toBeGreaterThanOrEqual(1)
    }
  } finally {
    await ws.close()
  }
})
