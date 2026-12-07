// Selection (O3): Cmd+click, Shift+click, Cmd+drag, auto-scroll, and the
// batch operations on a selection — indent, outdent, move to…, delete —
// each one Cmd+Z.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

const TREE = `${HEAD}*** Alpha
*** Bravo
**** Bravo one
**** Bravo two
*** Charlie
*** Delta
*** Echo
`

// The outline's shape, with every row's property drawer taken out (docs/plans/row-ids-and-times.md).
const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))

const row = (page: Page, title: string) =>
  page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }),
    })
    .first()

const text = (page: Page, title: string) =>
  row(page, title).locator('.block-editor-input').first()

async function selected(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.outline-item-row.is-selected .block-editor-input')]
      .map((el) => (el.textContent ?? '').trim())
      .filter((t) => t !== ''),
  )
}

async function expand(page: Page, title: string) {
  await row(page, title).locator('.outline-item-toggle').first().click()
  await page.waitForTimeout(400)
}

test('Cmd+click toggles rows; Shift+click takes a range', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expand(page, 'Bravo')

    await text(page, 'Alpha').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Bravo one').click({ modifiers: ['ControlOrMeta'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo one', 'Charlie'])

    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo one'])

    // Shift+click measures from the last Cmd+clicked row, across levels.
    await text(page, 'Delta').click({ modifiers: ['Shift'] })
    expect(await selected(page)).toEqual(['Bravo one', 'Bravo two', 'Charlie', 'Delta'])

    // From the row being edited when nothing is selected.
    await page.keyboard.press('Escape')
    await text(page, 'Alpha').click()
    await text(page, 'Bravo').click({ modifiers: ['Shift'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo'])

    // Cmd+click with a row being edited: that row joins first.
    await page.keyboard.press('Escape')
    await text(page, 'Echo').click()
    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    expect(await selected(page)).toEqual(['Charlie', 'Echo'])
  } finally {
    await ws.close()
  }
})

test('Cmd+drag adds a marquee to the selection', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Alpha').click({ modifiers: ['ControlOrMeta'] })

    // Drag from the whitespace right of Delta down past Echo, holding Cmd.
    const d = present(await row(page, 'Delta').boundingBox())
    const e = present(await row(page, 'Echo').boundingBox())
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.move(d.x + d.width - 4, d.y + d.height / 2)
    await page.mouse.down()
    await page.mouse.move(d.x + d.width - 30, e.y + e.height - 2, { steps: 8 })
    await page.mouse.up()
    await page.keyboard.up('ControlOrMeta')
    expect(await selected(page)).toEqual(['Alpha', 'Delta', 'Echo'])
  } finally {
    await ws.close()
  }
})

test('Tab and Shift+Tab move the selection, and one Cmd+Z undoes each', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Delta').click({ modifiers: ['ControlOrMeta'] })

    await page.keyboard.press('Tab')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n**** Charlie\n**** Delta\n*** Echo')
    // The rows keep their selection through the move.
    expect(await selected(page)).toEqual(['Charlie', 'Delta'])

    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n*** Charlie\n*** Delta\n*** Echo')

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n**** Charlie\n**** Delta\n*** Echo')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n*** Charlie\n*** Delta\n*** Echo')
  } finally {
    await ws.close()
  }
})

// Reported 2026-09-28 with a recording: Tab and Shift+Tab on five selected
// rows slid unrelated rows up and down. Each list refetched on its own, so a
// frame showed the rows in neither parent; the outline, scrolled to its end,
// shifted by their height, and the rows' layout animation slid everything
// back from there. An indent moves rows sideways only: no row's top moves.
const LONG = `${HEAD}${Array.from({ length: 30 }, (_, i) => `*** Row ${String(i + 1).padStart(2, '0')}\n`).join('')}*** Deck
**** Deck one
**** Pick one
**** Pick two
**** Pick three
**** Pick four
**** Pick five
*** After
**** After one
**** After two
`

/** Every row's top on each frame for `ms`, as the largest drift of any row. */
function worstDrift(page: Page, ms: number): Promise<{ row: string; drift: number }> {
  return page.evaluate((ms) => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise((resolve) => {
    const tops = new Map<string, number[]>()
    const start = performance.now()
    const sample = () => {
      for (const r of document.querySelectorAll('.outline-item-row[data-row-key]')) {
        const name = (r.querySelector('.block-editor-input')?.textContent ?? '').trim()
        if (!tops.has(name)) tops.set(name, [])
        inPage(tops.get(name)).push(r.getBoundingClientRect().top)
      }
      if (performance.now() - start < ms) { requestAnimationFrame(sample); return }
      let worst = { row: '', drift: 0 }
      for (const [row, ys] of tops) {
        const drift = Math.max(...ys) - Math.min(...ys)
        if (drift > worst.drift) worst = { row, drift }
      }
      resolve(worst)
    }
    requestAnimationFrame(sample)
  }) }, ms)
}

test('Tab and Shift+Tab on a selection leave every row at its height', async () => {
  const ws = await launchWith(LONG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expand(page, 'Deck')
    await expand(page, 'After')
    await page.evaluate(() => {
      const main = document.querySelector('.app-main')
      if (main) main.scrollTop = main.scrollHeight
    })
    await page.waitForTimeout(300)
    await text(page, 'Pick one').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Pick five').click({ modifiers: ['Shift'] })
    expect(await selected(page)).toEqual(['Pick one', 'Pick two', 'Pick three', 'Pick four', 'Pick five'])

    for (const key of ['Tab', 'Shift+Tab']) {
      const recording = worstDrift(page, 800)
      await page.waitForTimeout(60)
      await page.keyboard.press(key)
      const { row: moved, drift } = await recording
      expect(drift, `${key}: "${moved}" moved ${drift}px`).toBeLessThanOrEqual(1)
    }
    await expect.poll(() => org(ws.dir)).toContain('**** Deck one\n**** Pick one\n')
  } finally {
    await ws.close()
  }
})

test('a selected child travels with its selected parent', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expand(page, 'Bravo')
    await text(page, 'Bravo').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Bravo one').click({ modifiers: ['ControlOrMeta'] })
    await page.keyboard.press('Tab')
    // Bravo goes under Alpha with both its children; Bravo one stays Bravo's.
    await expect.poll(() => org(ws.dir)).toContain('*** Alpha\n**** Bravo\n***** Bravo one\n***** Bravo two\n*** Charlie')
  } finally {
    await ws.close()
  }
})

test('the menu moves and deletes the whole selection', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Alpha').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Echo').click({ modifiers: ['ControlOrMeta'] })

    await row(page, 'Alpha').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Move 2 blocks to…' }).click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Charlie')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Charlie'])
    await page.keyboard.press('Enter')
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n**** Alpha\n**** Echo\n*** Delta')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Alpha\n*** Bravo')

    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Delta').click({ modifiers: ['ControlOrMeta'] })
    await row(page, 'Delta').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete 2 blocks' }).click()
    await expect.poll(() => org(ws.dir)).not.toContain('*** Charlie')
    expect(org(ws.dir)).not.toContain('*** Delta')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n*** Delta')
  } finally {
    await ws.close()
  }
})

const BLANK = '00000000-0000-4000-a000-0000000000b1'

/** The Trash's file, '' when none is written. */
const trashText = (dir: string) => {
  try {
    return readFileSync(join(dir, '.aleph', 'trash.org'), 'utf8')
  } catch {
    return ''
  }
}

test('Delete on a selection takes its empty rows away for good, and one Cmd+Z brings every row back', async () => {
  const ws = await launchWith(`${HEAD}*** Charlie\n*** \n${drawer(BLANK)}*** Delta\n*** Echo\n`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Delta').click({ modifiers: ['Shift'] })
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(3)

    await row(page, 'Delta').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete 3 blocks' }).click()
    await expect.poll(() => org(ws.dir)).not.toContain('*** Charlie')
    // The row with text goes to the Trash; the blank one goes for good (the answer of 2026-12-01).
    await expect.poll(() => trashText(ws.dir)).toContain('Delta')
    expect(trashText(ws.dir)).not.toContain(BLANK)

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n*** \n*** Delta')
    expect(workspaceText(ws.dir)).toContain(`:ID: ${BLANK}`)

    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => org(ws.dir)).not.toContain('*** Charlie')
    expect(trashText(ws.dir)).not.toContain(BLANK)
  } finally {
    await ws.close()
  }
})

test('a marquee dragged to the bottom edge scrolls and keeps selecting', async () => {
  const many = Array.from({ length: 60 }, (_, i) => `*** Row ${String(i + 1).padStart(2, '0')}\n`).join('')
  const ws = await launchWith(HEAD + many)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const first = present(await row(page, 'Row 01').boundingBox())
    const view = page.viewportSize() ?? { width: 1200, height: 800 }
    await page.mouse.move(first.x + first.width - 4, first.y + first.height / 2)
    await page.mouse.down()
    await page.mouse.move(first.x + first.width - 40, view.height - 6, { steps: 10 })
    // Hold at the edge while the view scrolls.
    await page.waitForTimeout(2500)
    await page.mouse.move(first.x + first.width - 41, view.height - 5)
    await page.mouse.up()
    const scrolled = await page.evaluate(() => document.querySelector('.app-main')?.scrollTop ?? 0)
    expect(scrolled).toBeGreaterThan(200)
    const picked = await selected(page)
    expect(picked[0]).toBe('Row 01')
    expect(picked.length).toBeGreaterThan(30)
  } finally {
    await ws.close()
  }
})

test('a selection over a properties table takes the values and leaves the field names', async () => {
  const PROJECT = 'se000000-0000-4000-a000-000000000001'
  const PEOPLE = 'se000000-0000-4000-a000-000000000002'
  const def = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:TYPE: free\n:MULTI: false\n:END:\n`
  const ws = await launchWith(`${HEAD}*** Meeting  :meeting:
:PROPERTIES:
:ID: se000000-0000-4000-a000-000000000010
:CREATED: ${STAMP}
:project: Apollo
:people: Joana
:END:
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** meeting
**** Fields
:PROPERTIES:
:ID: se000000-0000-4000-a000-000000000011
:CREATED: ${STAMP}
:KIND: fields
:END:
***** [[ref:${PROJECT}][project]]
***** [[ref:${PEOPLE}][people]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** project
${def(PROJECT)}*** people
${def(PEOPLE)}`)
  const { page } = ws
  const names = page.locator('.property-table-key')
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'Meeting').locator('.outline-item-bullet').first().click()
    await page.waitForTimeout(600)
    await expect(names.locator('.outline-item-bullet')).toHaveCount(2)

    // From the last value, Shift+↑ past the start of its text selects rows:
    // the two values, never the names between them. (One more press takes
    // the page's title.)
    await page.locator('.property-field-values .block-editor-input', { hasText: /^Joana$/ }).click()
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
    await expect.poll(() => selected(page)).toEqual(['Apollo', 'Joana'])

    // Deleting them leaves each name its definition's place in Properties:
    // as a row, the name went, and the table drew the field as a key no
    // tag binds, with no bullet.
    await page.keyboard.press('Backspace')
    await expect(page.locator('.property-field-values .block-editor-input', { hasText: /^(Apollo|Joana)$/ })).toHaveCount(0)
    await expect(names.locator('.outline-item-bullet')).toHaveCount(2)
    await expect(names.locator('.clone-pill')).toHaveText(['project', 'people'])
  } finally {
    await ws.close()
  }
})

// A text drag runs past its row's start or end and stays a text selection;
// one into another row sweeps rows (the Inbox of 2026-10-28, with two
// recordings: a drag from a title's end, and one from mid-row, leftward).
const PAGE = `${HEAD}*** A page title
**** Selecting some words here
**** The next row
`

test("a text drag past its line's start stays the text's, and one into the next row sweeps rows", async () => {
  const ws = await launchWith(PAGE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'A page title').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['A page title'])
    // The title and the rows fly in on their morph after the hoist: a box read
    // before it ends is mid-slide (docs/testing.md), so every read waits for
    // `transform: none` on each of them and on what holds them.
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll('.app-main .hoist-title, .app-main .outline-item-row')].every((el) => {
            for (let node: Element | null = el; node !== null; node = node.parentElement) {
              if (getComputedStyle(node).transform !== 'none') return false
            }
            return true
          }),
        ),
      )
      .toBe(true)
    const selection = () => page.evaluate(() => window.getSelection()?.toString() ?? '')

    // From mid-row toward its start, past the text's left edge, on its line.
    const words = present(await text(page, 'Selecting some words here').boundingBox())
    const y = words.y + words.height / 2
    await page.mouse.move(words.x + words.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(words.x - 40, y, { steps: 12 })
    await page.mouse.up()
    expect(await selected(page)).toEqual([])
    const fromRow = await selection()
    expect(fromRow.length).toBeGreaterThan(3)
    expect('Selecting some words here'.startsWith(fromRow), fromRow).toBe(true)

    // The first drag's selection raises the formatting toolbar a moment later,
    // over the title's end where the next drag starts, and a press there lands
    // on its button. A key collapses the selection, and the case waits for the
    // toolbar to be gone, whether it came up or not.
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.floating-toolbar')).toHaveCount(0)

    // The title from its end, past its left edge: the whole title.
    const title = present(await page.locator('.hoist-title [contenteditable="true"], .hoist-title[contenteditable="true"]').first().boundingBox())
    const ty = title.y + title.height / 2
    await page.mouse.move(title.x + title.width - 2, ty)
    await page.mouse.down()
    await page.mouse.move(title.x - 60, ty, { steps: 12 })
    await page.mouse.up()
    expect(await selected(page)).toEqual([])
    expect(await selection()).toBe('A page title')

    // Into the next row: the rows, as before.
    const next = present(await text(page, 'The next row').boundingBox())
    await page.mouse.move(words.x + words.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(next.x + 10, next.y + next.height / 2, { steps: 12 })
    await page.mouse.up()
    expect(await selected(page)).toEqual(['Selecting some words here', 'The next row'])
  } finally {
    await ws.close()
  }
})
