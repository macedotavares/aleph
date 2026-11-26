// Search node criteria (O2b): node, text and date clauses, and the property
// clause's value picker, driven through the real panel.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const OLD = '[2026-01-05 Mon 09:00]'
const SEARCH = 'aa000000-0000-4000-a000-000800000099'
const STAGE = 'a1000000-0000-4000-a000-000800000001'
const TODO = 'aa000000-0000-4000-a000-000800000021'
const DOING = 'aa000000-0000-4000-a000-000800000022'

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${OLD}\n${extra}:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-0008000000${String(n).padStart(2, '0')}`

// Everything is from January except "Fresh", which has no drawer and so is
// created on load.
const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Reading list
${drawer(id(1))}**** Dune
${drawer(id(2), `:stage: [[id:${TODO}][Todo]]\n`)}***** Chapter one
${drawer(id(3))}**** About the sea
${drawer(id(4), `:stage: [[id:${TODO}][Todo]]\n`)}*** Ideas
${drawer(id(5), `:stage: [[id:${DOING}][Doing]]\n`)}*** Fresh
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** stage
${drawer(STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer('cc000000-0000-4000-a000-000800000001', ':KIND: options\n')}***** Backlog
${drawer('aa000000-0000-4000-a000-000800000020')}***** Todo
${drawer(TODO)}***** Doing
${drawer(DOING)}`

const org = (dir: string) => workspaceText(dir)

async function openShelf(page: Page) {
  await gotoSection(page, 'Library')
  const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Shelf$/ }) }).first()
  await row.locator('.outline-item-toggle').first().click()
  await expect(page.locator('.search-setup-panel')).toBeVisible()
}

// The rows listed under the search node, by title.
async function results(page: Page): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate(() => {
    const own = [...document.querySelectorAll('.block-editor-input')].find(
      (el) => (el.textContent ?? '').trim() === 'Shelf',
    )
    const item = own?.closest('.outline-item')
    const out = new Set<string>()
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      // The panel's own rows (a node clause's picked node) aren't results.
      if (el === own || el.closest('.search-setup-panel')) continue
      const t = (el.textContent ?? '').trim()
      if (t) out.add(t)
    }
    return [...out].sort()
  })
}

const addButton = (page: Page, label: string) =>
  page.locator('.search-setup-actions button', { hasText: label })

test('node, text and date clauses', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)

    // Node · descendant of · Reading list
    await addButton(page, '+ Node').click()
    const node = page.locator('.search-clause-row').last()
    await node.locator('.search-clause-op-select').selectOption('descendant-of')
    await node.locator('.search-clause-nodes .outline-item-add-row').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Reading')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Reading list'])
    await page.keyboard.press('Enter')
    // The picked node is a real outline row, drawn as a clone pill and
    // collapsed: its children (Dune, About the sea) aren't shown.
    const value = node.locator('.search-clause-nodes')
    await expect(value.locator('.clone-pill')).toHaveText('Reading list')
    await expect(value.locator('.clone-pill')).toHaveCount(1)
    await expect(value.locator('.outline-item-add-row')).toHaveCount(0)
    expect(await results(page)).toEqual(['About the sea', 'Chapter one', 'Dune'])
    await expect.poll(() => org(ws.dir)).toContain(`{"kind":"relation","relation":"descendant-of","target":"${id(1)}"}`)

    // … and Text contains "sea"
    await addButton(page, '+ Text').click()
    await page.locator('.search-clause-row').last().locator('input').fill('sea')
    expect(await results(page)).toEqual(['About the sea'])
    // Remove both; the button shows on hover.
    for (let i = 0; i < 2; i++) {
      const row = page.locator('.search-clause-row').first()
      await row.hover()
      await row.locator('[title="Remove clause"]').click()
    }
    await expect(page.locator('.search-clause-row')).toHaveCount(0)

    // Created in the last 7 days: only the block made on load.
    await addButton(page, '+ Date').click()
    expect(await results(page)).toEqual(['Fresh'])
    await expect.poll(() => org(ws.dir)).toContain('{"kind":"time","field":"created","op":"within","days":7}')
  } finally {
    await ws.close()
  }
})

test('a property clause picks from the options and the values in use, with counts', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Property').click()
    const clause = page.locator('.search-clause-row').last()
    await clause.locator('.search-clause-property-select').selectOption(STAGE)
    await expect(clause.locator('.search-clause-op-select')).toHaveValue('has-any')

    await clause.locator('.search-clause-add-value').click()
    const items = page.locator('.picker-item')
    // "This node" and its parent first, as on every Free field, then the
    // options in their order, each with the blocks carrying it.
    await expect(items).toHaveText(['This node', 'This node’s parent', 'Backlog0', 'Todo2', 'Doing1'])
    // Nobody uses Backlog yet.
    await expect(items.nth(2)).toHaveClass(/is-muted/)
    await expect(items.nth(3)).not.toHaveClass(/is-muted/)

    await items.nth(3).click()
    await page.keyboard.press('Escape')
    expect(await results(page)).toEqual(['About the sea', 'Dune'])
  } finally {
    await ws.close()
  }
})

test('a node clause\'s value comes out of the search, never out of the workspace', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Node').click()
    const value = page.locator('.search-clause-row').last().locator('.search-clause-nodes')
    const pick = async () => {
      await value.locator('.outline-item-add-row').click()
      await expect(page.locator('.picker-search')).toBeFocused()
      await page.keyboard.type('Ideas')
      await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Ideas'])
      await page.keyboard.press('Enter')
      await expect(value.locator('.clone-pill')).toHaveText('Ideas')
    }

    // Backspace on the pill, twice: select, then remove.
    await pick()
    await value.locator('.pill-widget').click()
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await expect(value.locator('.outline-item-add-row')).toHaveCount(1)

    // Cmd+Backspace, which on a tree row deletes the block.
    await pick()
    await value.locator('.pill-widget').click()
    await page.keyboard.press('ControlOrMeta+Backspace')
    await expect(value.locator('.outline-item-add-row')).toHaveCount(1)

    // The menu's Delete says what it does here.
    await pick()
    await value.locator('.outline-item-row').first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Remove from search' }).click()
    await expect(value.locator('.outline-item-add-row')).toHaveCount(1)

    // Ideas is still in the Library, and still in the file.
    await page.waitForTimeout(1500)
    expect(org(ws.dir)).toContain('*** Ideas')
  } finally {
    await ws.close()
  }
})

test('the node clause offers the blocks edited most recently before anything is typed', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Node').click()
    const node = page.locator('.search-clause-row').last()
    await node.locator('.search-clause-nodes .outline-item-add-row').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    const titles = page.locator('.picker-item .suggestion-row-title')
    await expect(titles.first()).toBeVisible()
    await expect(titles).toContainText(['Reading list'])
  } finally {
    await ws.close()
  }
})

test('a Shape clause finds the blocks with children, and Not the ones without', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Shape').click()
    const clause = page.locator('.search-clause-row').last()
    await expect(clause.locator('.search-clause-op-select')).toHaveValue('children')
    await expect.poll(() => results(page)).toEqual(expect.arrayContaining(['Reading list', 'Dune']))
    expect(await results(page)).not.toContain('Fresh')
    await clause.locator('.search-clause-op-select').selectOption('no-children')
    await expect.poll(() => results(page)).toEqual(expect.arrayContaining(['Fresh', 'Ideas']))
    expect(await results(page)).not.toContain('Reading list')
    await expect.poll(() => org(ws.dir)).toContain('{"kind":"not","child":{"kind":"shape","shape":"children"}}')
  } finally {
    await ws.close()
  }
})

test('Created, Edited and Done take today with "on" alone; before and after ask for a day', async () => {
  // Their times are never in the future: "after today" found nothing and
  // "before today" all but today (2026-10-11).
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Date').click()
    const clause = page.locator('.search-clause-row').last()
    const op = clause.locator('.search-clause-op-select').nth(1)

    await op.selectOption('on')
    await expect(clause.locator('.search-clause-chip')).toHaveText('today')
    expect(await results(page)).toEqual(['Fresh'])
    await expect.poll(() => org(ws.dir)).toContain('{"kind":"time","field":"created","op":"on","date":"today"}')

    await op.selectOption('after')
    await expect(clause.locator('.search-clause-chip')).toHaveCount(0)
    await expect(clause.getByText('Pick a date')).toBeVisible()

    await op.selectOption('on')
    await expect(clause.locator('.search-clause-chip')).toHaveText('today')
  } finally {
    await ws.close()
  }
})

// Found 2026-10-19 (the backlog in the workspace): a search on #backlog
// offered none of the fields #backlog has through #tarefa, which it extends.
test('a search on a tag offers the fields the tag inherits (T7)', async () => {
  const BUG_SEARCH = id(90)
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Bugs
${drawer(BUG_SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["bug"]}]}}\n')}*** Crash  :bug:
${drawer(id(91), `:stage: [[id:${TODO}][Todo]]\n`)}*** Typo  :bug:
${drawer(id(92), `:stage: [[id:${DOING}][Doing]]\n`)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** task
${drawer(id(93))}**** Fields
${drawer(id(94), ':KIND: fields\n')}***** [[ref:${STAGE}][stage]]
*** bug
${drawer(id(95), ':EXTENDS: task\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** stage
${drawer(STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer('cc000000-0000-4000-a000-000800000001', ':KIND: options\n')}***** Todo
${drawer(TODO)}***** Doing
${drawer(DOING)}`
  const ws = await launchWith(source)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Bugs$/ }) }).first()
    await row.locator('.outline-item-toggle').first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    const add = addButton(page, '+ Property')
    await expect(add).toBeEnabled()
    await add.click()
    const clause = page.locator('.search-clause-row').last()
    await expect(clause.locator(`.search-clause-property-select option[value="${STAGE}"]`)).toHaveCount(1)
    await clause.locator('.search-clause-property-select').selectOption(STAGE)
    await clause.locator('.search-clause-add-value').click()
    await page.locator('.picker-item', { hasText: /^Todo/ }).click()
    await page.keyboard.press('Escape')
    const queryOf = () => {
      const text = org(ws.dir)
      const at = text.indexOf(`:ID: ${BUG_SEARCH}`)
      return text.slice(at, text.indexOf(':END:', at))
    }
    await expect.poll(queryOf).toContain('"kind":"property"')
    // The search lists the bug whose stage is Todo, and no other.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const own = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === 'Bugs')
          const item = own?.closest('.outline-item')
          return [...(item?.querySelectorAll('.block-editor-input') ?? [])]
            .filter((el) => el !== own && !el.closest('.search-setup-panel'))
            .map((el) => (el.textContent ?? '').trim())
            .filter((t) => t !== '')
        }),
      )
      .toEqual(['Crash'])
  } finally {
    await ws.close()
  }
})

// Where a node was made (docs/plans/where-made.md): + Place finds the rows
// made at a place, or at any place part of it.
test('a place clause finds the rows made there, places part of it included', async () => {
  const PART_OF = 'a1000000-0000-4000-a000-000800000077'
  const place = (n: number) => `ab000000-0000-4000-a000-0008000000${String(n).padStart(2, '0')}`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Portugal  :place:
${drawer(place(1))}*** Lisboa  :place:
${drawer(place(2), `:within: [[id:${place(1)}][Portugal]]\n`)}*** Alvalade  :place:
${drawer(place(3), `:within: [[id:${place(2)}][Lisboa]]\n`)}*** Porto  :place:
${drawer(place(4), `:within: [[id:${place(1)}][Portugal]]\n`)}*** Written in Alvalade
${drawer(id(10), `:MADE_AT: [[id:${place(3)}]]\n`)}*** Written in Porto
${drawer(id(11), `:MADE_AT: [[id:${place(4)}]]\n`)}*** Written nowhere
${drawer(id(12))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** within
${drawer(PART_OF, ':TYPE: node\n:MULTI: false\n:PART_OF: t\n')}`)
  const { page } = ws
  try {
    await openShelf(page)
    await addButton(page, '+ Place').click()
    const clause = page.locator('.search-clause-row').last()
    await expect(clause.locator('.search-clause-op-select')).toHaveValue('made-at')
    await clause.locator('.search-clause-nodes .outline-item-add-row').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Lisboa')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Lisboa'])
    await page.keyboard.press('Enter')
    expect(await results(page)).toEqual(['Written in Alvalade'])
    await clause.locator('.search-clause-op-select').selectOption('not-made-at')
    expect(await results(page)).not.toContain('Written in Alvalade')
  } finally {
    await ws.close()
  }
})
