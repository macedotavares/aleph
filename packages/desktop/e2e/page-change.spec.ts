// A page that gives way to another lands whole, and lays the page out once
// (your Inbox, 2026-11-11: a pinned page's title came 0.35 to 0.88 s before
// its rows, over the rows of the page before). Every row carries a
// `layoutId`, so motion measured each leaving row as React removed them one
// at a time, the page laid out again for each (`lib/row-layout-group.ts`);
// each note set its height from script as it mounted, the page laid out
// again for each note (`BlockNote`); and a search node's page read its
// node, its query and its results after it opened, showing the rows it had
// before under its title meanwhile (`usePrefetchPage`).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith } from './workspace.js'

const STAMP = '[2026-11-11 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const FIRST = 'pc000000-0000-4000-a000-000000000001'
const SECOND = 'pc000000-0000-4000-a000-000000000002'
const ROWS = 40
const rowId = (page: number, i: number) => `pc000000-0000-4000-a${page}00-${String(i).padStart(12, '0')}`
const LONG_NOTE = 'a note long enough to wrap onto a second line under its row, '.repeat(3).trim()

const rows = (page: number, label: string) =>
  Array.from({ length: ROWS }, (_, i) => {
    const note = page === 1 && i === 0 ? 'a short note\n' : page === 1 && i === 1 ? `${LONG_NOTE}\n` : ''
    return `**** ${label} ${i + 1}\n${drawer(rowId(page, i))}${note}`
  }).join('')

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${FIRST}][First page]]
*** [[id:${SECOND}][Second page]]
** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First page
${drawer(FIRST)}${rows(1, 'First')}*** Second page
${drawer(SECOND)}${rows(2, 'Second')}`

const pin = (page: Page, name: string) => page.locator('.sidebar-pinned-title', { hasText: name }).first()
const pageRow = (page: Page, text: string) =>
  page.locator('.app-main:not(.app-main--side) .block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()

test('a pinned page that gives way to another measures none of its rows as they go', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await pin(page, 'First page').click()
    await expect(page.locator('.hoist-title')).toHaveText(['First page'])
    await expect(pageRow(page, `First ${ROWS}`)).toBeAttached()

    // Every measure of a row's box from here on, by the row it belongs to.
    await page.evaluate(() => {
      const w = window as unknown as { __measured: string[] }
      w.__measured = []
      const own = Element.prototype.getBoundingClientRect
      Element.prototype.getBoundingClientRect = function (this: Element) {
        if (this.classList.contains('outline-item')) {
          const id = this.querySelector<HTMLElement>(':scope > .outline-item-row')?.dataset['rowBlockId']
          if (id !== undefined) w.__measured.push(id)
        }
        return own.call(this)
      }
    })
    await pin(page, 'Second page').click()
    await expect(page.locator('.hoist-title')).toHaveText(['Second page'])
    await expect(pageRow(page, `Second ${ROWS}`)).toBeAttached()

    const measured = await page.evaluate(() => (window as unknown as { __measured: string[] }).__measured)
    const leaving = new Set(Array.from({ length: ROWS }, (_, i) => rowId(1, i)))
    expect(measured.filter((id) => leaving.has(id))).toEqual([])
  } finally {
    await ws.close()
  }
})

test('a note is as tall as its lines, set by nothing but its text, and grows as it is typed', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await pin(page, 'First page').click()
    await expect(page.locator('.hoist-title')).toHaveText(['First page'])
    const notes = page.locator('.app-main:not(.app-main--side) textarea.block-note')
    const short = notes.nth(0)
    const long = notes.nth(1)
    await expect(short).toHaveValue('a short note')
    await expect(long).toHaveValue(LONG_NOTE)

    const box = (el: typeof short) =>
      el.evaluate((t: HTMLTextAreaElement) => ({
        height: t.getBoundingClientRect().height,
        line: parseFloat(getComputedStyle(t).lineHeight),
        inline: t.style.height,
        scroll: t.scrollHeight,
        client: t.clientHeight,
      }))
    const one = await box(short)
    const two = await box(long)
    expect(one.inline).toBe('')
    expect(two.inline).toBe('')
    // The long note wraps once: one line taller than the short one, nothing hidden.
    expect(Math.abs(two.height - one.height - one.line)).toBeLessThan(0.5)
    expect(two.scroll).toBe(two.client)

    // Typing it onto a third line grows it by a line.
    await long.click()
    await page.keyboard.type(` ${LONG_NOTE}`)
    const three = await box(long)
    expect(three.height - two.height).toBeGreaterThanOrEqual(one.line - 0.5)
    expect(three.scroll).toBe(three.client)
  } finally {
    await ws.close()
  }
})

const PEOPLE = 'pc000000-0000-4000-a000-000000000011'
const PROJECTS = 'pc000000-0000-4000-a000-000000000012'
const byTag = (tag: string) => `:KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["${tag}"]}]}}\n`
const searchDrawer = (id: string, tag: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${byTag(tag)}:END:\n`

const SEARCHES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${PEOPLE}][People]]
*** [[id:${PROJECTS}][Projects]]
** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** People
${searchDrawer(PEOPLE, 'person')}*** Projects
${searchDrawer(PROJECTS, 'project')}*** Ana :person:
*** Rui :person:
*** Aurora :project:
*** Norte :project:
** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
*** project
`

test('a pinned search node opens with its results under its title, never the page before\'s', async () => {
  const ws = await launchWith(SEARCHES)
  try {
    const { page } = ws
    await pin(page, 'People').click()
    await expect(page.locator('.hoist-title')).toHaveText(['People'])
    await expect(pageRow(page, 'Ana')).toBeAttached()

    // Every update of the page from here on: its titles, and its rows' texts.
    await page.evaluate(() => {
      const w = window as unknown as { __updates: Array<{ titles: string[]; rows: string[] }> }
      w.__updates = []
      const read = () => w.__updates.push({
        titles: [...document.querySelectorAll('.hoist-title')].map((el) => (el.textContent ?? '').trim()),
        rows: [...document.querySelectorAll('.app-main:not(.app-main--side) .block-editor-input:not([data-title-row])')]
          .map((el) => (el.textContent ?? '').replace(/​/g, '').trim()),
      })
      new MutationObserver(read).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await pin(page, 'Projects').click()
    await expect(page.locator('.hoist-title')).toHaveText(['Projects'])
    await expect(pageRow(page, 'Aurora')).toBeAttached()

    const updates = await page.evaluate(() => (window as unknown as { __updates: Array<{ titles: string[]; rows: string[] }> }).__updates)
    const underProjects = updates.filter((u) => u.titles.includes('Projects'))
    expect(underProjects.length).toBeGreaterThan(0)
    expect(underProjects.filter((u) => u.rows.includes('Ana') || u.rows.includes('Rui'))).toEqual([])
    expect(underProjects.filter((u) => !u.rows.includes('Aurora'))).toEqual([])
  } finally {
    await ws.close()
  }
})
