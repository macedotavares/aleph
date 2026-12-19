// Formulas reading the nodes above them (#1576,
// docs/plans/formula-ancestors.md step 6), in the packaged app.
//
// PARENT and ANCESTOR stand where a link to the node they find stands: a
// sentence typed under an invoice reads its parent's own Unit price, picked
// with the picker, and follows the line to another invoice and back with
// undo. A count of levels and a tag each find their node, and Tab and
// Shift+Tab move what a count finds while a tag's stays. The three errors say
// why in words. A tag added above a formula that found none lands its value
// with no reload, and a rename keeps it, the file's label following. A
// property set by a formula reading a project's rate follows the rate. The
// picker offers PARENT and ANCESTOR with their words, the parent's own
// properties after `PARENT[`, and the tags alone after `ANCESTOR(#`. In a
// day, PARENT is the day.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { drawer, heading } from '../test-support/org-headings.js'
import { computedOn, option, options, openOnHome } from './formula-sales.js'

const id = (n: number) => `f7600000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const INVOICE_7 = id(1)
const LINE = id(2)
const INVOICE_8 = id(3)
const PLANNING = id(4)
const ACTIONS = id(5)
const BOOK = id(6)
const DUE = id(7)
const NEXT = id(8)
const FAR = id(9)
const UNTAGGED = id(10)
const ZERO = id(11)
const LOOSE = id(12)
const FOUND = id(13)
const PROJECT = id(14)
const TASK_A = id(15)
const TASK_B = id(16)
const DAY = id(17)
const DAY_ROW = id(18)
const INVOICE_TAG = id(20)
const MEETING_TAG = id(21)
const PROJECT_TAG = id(22)
const TASK_TAG = id(23)
const PRICE = id(30)
const DATE = id(31)
const RATE = id(32)
const HOURS = id(33)
const COST = id(34)

const FORMULA = ':KIND: formula\n'
/** Today, as the Calendar opens on it: its year, month and day headings. */
const NOW = new Date()
const YEAR = String(NOW.getFullYear())
const MONTH = `${YEAR}-${String(NOW.getMonth() + 1).padStart(2, '0')}`
const DATE_OF_DAY = `${MONTH}-${String(NOW.getDate()).padStart(2, '0')}`
const MONTH_NAME = NOW.toLocaleString('en-GB', { month: 'long' })
const WEEKDAY = NOW.toLocaleString('en-GB', { weekday: 'long' })
const MEETING = `[[id:${MEETING_TAG}][meeting]]`
const ON_DATE = `[@[[id:${DATE}][date]]]`

/** Invented, as every fixture is: two invoices, a meeting with its actions, formulas that find nothing, a project with its tasks, and a day. */
const TREE =
  heading(1, 'Root', ROOT) +
  heading(2, 'Home', HOME) +
  heading(3, 'Invoice 7  :invoice:', INVOICE_7, ':unit_price: 12\n') +
  heading(4, 'the price is', LINE) +
  heading(3, 'Invoice 8  :invoice:', INVOICE_8, ':unit_price: 10\n') +
  heading(3, 'Planning call  :meeting:', PLANNING, ':date: <2026-12-20 Sun>\n') +
  heading(4, 'Actions', ACTIONS) +
  heading(5, 'Book the room', BOOK) +
  heading(5, `Due =ANCESTOR(${MEETING})${ON_DATE}+7`, DUE, FORMULA) +
  heading(5, `Next =ANCESTOR(2)${ON_DATE}+1`, NEXT, FORMULA) +
  heading(3, 'Far =ANCESTOR(5)', FAR, FORMULA) +
  heading(3, `Untagged =ANCESTOR(${MEETING})`, UNTAGGED, FORMULA) +
  heading(3, 'Zero =ANCESTOR(0)', ZERO, FORMULA) +
  heading(3, 'Loose', LOOSE) +
  heading(4, `Found =ANCESTOR(${MEETING})`, FOUND, FORMULA) +
  heading(3, 'Garden path  :project:', PROJECT, ':rate: 50\n') +
  heading(4, 'Dig the beds  :task:', TASK_A, ':hours: 2\n') +
  heading(4, 'Plant the bulbs  :task:', TASK_B, ':hours: 3\n') +
  `** Calendar\n${drawer('00000000-0000-0000-0000-000000000003')}*** ${YEAR}\n**** ${MONTH} ${MONTH_NAME}\n` +
  heading(5, `${DATE_OF_DAY} ${WEEKDAY}`, DAY) +
  heading(6, 'Today =PARENT', DAY_ROW, FORMULA) +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'invoice', INVOICE_TAG) +
  heading(4, 'Fields', id(40), ':KIND: fields\n') +
  `***** [[ref:${PRICE}][unit_price]]\n` +
  heading(3, 'meeting', MEETING_TAG) +
  heading(4, 'Fields', id(41), ':KIND: fields\n') +
  `***** [[ref:${DATE}][date]]\n` +
  heading(3, 'project', PROJECT_TAG) +
  heading(4, 'Fields', id(42), ':KIND: fields\n') +
  `***** [[ref:${RATE}][rate]]\n` +
  heading(3, 'task', TASK_TAG) +
  heading(4, 'Fields', id(43), ':KIND: fields\n') +
  `***** [[ref:${HOURS}][hours]]\n***** [[ref:${COST}][cost]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'unit_price', PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'date', DATE, ':TYPE: date\n:MULTI: false\n') +
  heading(3, 'rate', RATE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'hours', HOURS, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'cost', COST, ':TYPE: number\n:MULTI: false\n:SET_BY: formula\n') +
  heading(4, `=[@[[id:${HOURS}][hours]]]*ANCESTOR([[id:${PROJECT_TAG}][project]])[@[[id:${RATE}][rate]]]`, id(44), FORMULA)

/** A row on the page, by its block. */
const row = (page: Page, block: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${block}"]`).first()
const editorOf = (page: Page, block: string) => row(page, block).locator('.block-editor-input').first()
/** A formula row's value at rest, or its error's token and words. */
const value = (page: Page, block: string) => row(page, block).locator('.formula-rest .formula-value')
const error = (page: Page, block: string) => row(page, block).locator('.formula-rest .formula-error')
const errorWords = (page: Page, block: string) => row(page, block).locator('.formula-rest .formula-error-words')
/** What a sentence's formula draws in its place. */
const drawn = (page: Page, block: string) =>
  row(page, block)
    .locator('.inline-formula')
    .first()
    .evaluate((el) => (el.getAttribute('data-formula-value') ?? '').replace(/\s/gu, ' '))

/** The heading a heading sits under in the files, found by its words. */
function headingAbove(text: string, words: string): string {
  const headings = text.split('\n').filter((line) => /^\*+ /u.test(line))
  const at = headings.findIndex((line) => line.includes(words))
  const level = headings[at]?.indexOf(' ') ?? 0
  return (
    headings
      .slice(0, Math.max(at, 0))
      .reverse()
      .find((line) => line.indexOf(' ') < level) ?? ''
  )
}

/** A row's children shown: its bullet pressed while it hides them. */
async function unfold(page: Page, block: string): Promise<void> {
  const folded = row(page, block).locator('.outline-item-bullet[data-collapsed]')
  if ((await folded.count()) > 0) await folded.first().click()
  await expect(folded).toHaveCount(0)
}

async function withTree(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    for (const block of [INVOICE_7, PLANNING, ACTIONS, LOOSE]) await unfold(ws.page, block)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** A row's caret put at its end. */
async function atEnd(page: Page, block: string): Promise<void> {
  await editorOf(page, block).click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
}

test('a sentence picks PARENT and the parent’s own unit price, reads 12, and the file keeps PARENT[@…]', async () => {
  await withTree(async (page, ws) => {
    await atEnd(page, LINE)
    await page.keyboard.type(' {=PA')
    await expect(option(page, 'PARENT')).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('[')
    await expect(option(page, 'Unit Price')).toBeVisible()
    await expect(option(page, 'Unit Price')).toContainText('12')
    await page.keyboard.press('Enter')
    await page.keyboard.type('}')
    await expect.poll(() => drawn(page, LINE)).toBe('12')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`the price is {=PARENT[@[[id:${PRICE}][unit_price]]]}`)
    // The reference draws as one chip, PARENT its owner, read as the parent's own.
    const chip = row(page, LINE).locator('.formula-field').first()
    await page.keyboard.press('ArrowLeft')
    await expect(chip).toHaveAttribute('data-field-of', 'parent')
    await expect(chip).toHaveAttribute('data-field-own', '')
  })
})

test('the line moved under Invoice 8 reads 10, and undo brings it back to 12', async () => {
  await withTree(async (page, ws) => {
    await atEnd(page, LINE)
    await page.keyboard.type(` {=PARENT[@`)
    await expect(option(page, 'Unit Price')).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('}')
    await expect.poll(() => drawn(page, LINE)).toBe('12')
    // Out of Invoice 7, past Invoice 8, into it.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    await page.keyboard.press('Tab')
    await expect.poll(() => drawn(page, LINE)).toBe('10')
    // Three moves, three steps back: Tab, the move down, Shift+Tab. Under Home
    // between them the line reads no unit price.
    const parentOf = () => headingAbove(workspaceText(ws.dir), 'the price is')
    for (const parent of ['Home', 'Home', 'Invoice 7']) {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(parentOf).toContain(parent)
    }
    await expect.poll(() => drawn(page, LINE)).toBe('12')
  })
})

test('a count finds what Tab moves, a tag keeps its node, and Shift+Tab brings the count back', async () => {
  await withTree(async (page) => {
    const due = await value(page, DUE).innerText()
    const next = await value(page, NEXT).innerText()
    expect(due).toContain('27')
    expect(next).toContain('21')
    // Tab on Due puts it under Book the room: the meeting is still above it.
    await editorOf(page, BOOK).click()
    await row(page, DUE).locator('.formula-rest').click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(value(page, DUE)).toHaveText(due)
    // Tab on Next puts it under Book the room too: two levels up is Actions, with no date.
    await row(page, NEXT).locator('.formula-rest').click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(value(page, NEXT)).toHaveText('1')
    await row(page, NEXT).locator('.formula-rest').click()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Escape')
    await expect(value(page, NEXT)).toHaveText(next)
  })
})

test('each error says why: too few levels, no node with the tag, a count that is no level', async () => {
  await withTree(async (page) => {
    await expect(error(page, FAR)).toHaveText('#REF!')
    await expect(errorWords(page, FAR)).toHaveText('Fewer than 5 levels are above this node. Use a smaller count.')
    await expect(error(page, UNTAGGED)).toHaveText('#REF!')
    await expect(errorWords(page, UNTAGGED)).toHaveText('No node above this one carries #meeting. Tag one, or move this node under one.')
    await expect(error(page, ZERO)).toHaveText('#NUM!')
    await expect(errorWords(page, ZERO)).toHaveText('ANCESTOR takes a whole number of levels, 1 or more: 1 is the parent.')
  })
})

test('a tag added above a formula that found none lands its value with no reload, and a rename keeps it', async () => {
  await withTree(async (page, ws) => {
    await expect(error(page, FOUND)).toHaveText('#REF!')
    await atEnd(page, LOOSE)
    await page.keyboard.type(' #meeting')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(value(page, FOUND)).toHaveText('Loose')
    // The tag renamed on its own page: the value stands, the file's label follows.
    await gotoSection(page, 'Tags')
    const tagRow = page.locator('.app-main .outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: /^meeting\u200B?$/u }) })
    await tagRow.locator('.outline-item-bullet').first().dblclick()
    await page.locator('.hoist-title').click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('call')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await expect.poll(() => workspaceText(ws.dir)).toContain(`Found =ANCESTOR([[id:${MEETING_TAG}][call]])`)
    await gotoSection(page, 'Notebook')
    await expect(value(page, FOUND)).toHaveText('Loose')
  })
})

test('a property set by a formula reading the project’s rate follows the rate', async () => {
  await withTree(async (page) => {
    await openOnHome(page, PROJECT)
    for (const task of [TASK_A, TASK_B]) await row(page, task).locator('.outline-item-bullet').first().click()
    await expect(computedOn(page, TASK_A, COST)).toHaveText('100')
    await expect(computedOn(page, TASK_B, COST)).toHaveText('150')
    const rate = page.locator(`.app-main .property-field-values[data-field-property-id="${RATE}"] .block-editor-input`).first()
    await rate.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('60')
    await expect(computedOn(page, TASK_A, COST)).toHaveText('120')
    await expect(computedOn(page, TASK_B, COST)).toHaveText('180')
  })
})

test('the picker offers PARENT and ANCESTOR with their words, and after PARENT[ the parent’s properties with their values', async () => {
  await withTree(async (page) => {
    await atEnd(page, LINE)
    await page.keyboard.press('Enter')
    await page.keyboard.type('=PA')
    await expect(option(page, 'PARENT')).toBeVisible()
    await expect(option(page, 'PARENT')).toContainText('This formula’s parent')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('ANC')
    const ancestor = options(page).filter({ hasText: 'ANCESTOR(levels or tag)' })
    await expect(ancestor).toBeVisible()
    await expect(ancestor).toContainText('Finds a node above this formula, by a count of levels or a tag')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).textContent.replace(/\u200B/gu, ''))).toBe('=ANCESTOR(')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('=PARENT[')
    await expect(options(page)).toHaveCount(1)
    await expect(option(page, 'Unit Price')).toContainText('12')
  })
})

test('in a day, PARENT is the day', async () => {
  await withTree(async (page) => {
    await gotoSection(page, 'Calendar')
    await expect(row(page, DAY_ROW).locator('.formula-rest .formula-value')).toContainText(String(NOW.getDate()))
  })
})

test('# after ANCESTOR( lists the tags alone', async () => {
  await withTree(async (page) => {
    await atEnd(page, LINE)
    await page.keyboard.press('Enter')
    await page.keyboard.type('=ANCESTOR(#mee')
    await expect(option(page, '#meeting')).toBeVisible()
    await expect(options(page)).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).textContent.replace(/\u200B/gu, ''))).toBe('=ANCESTOR(meeting')
    // The tag's link reads as a tag in the formula, by the window alone: the editor's text keeps the name (#1623).
    const pill = page.locator(`.block-editor-input:focus .inline-link[data-link-id="${MEETING_TAG}"]`)
    await expect(pill).toHaveCount(1)
    await expect.poll(() => pill.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"#"')
    expect(await pill.evaluate((el) => el.textContent)).toBe('meeting')
  })
})
