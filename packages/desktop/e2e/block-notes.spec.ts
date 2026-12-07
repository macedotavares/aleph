// Block notes (O6, docs/plans/o6-block-notes.md): plain text under a row,
// written as body lines under its heading. Alt+Enter opens and leaves one.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { inkIn, textInk } from './ink.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-26 Sat 09:00]'
const TARGET = 'ee000000-0000-4000-a000-000000000001'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const NOTES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plain row
*** Parent row
wraps a note already
**** Child row
*** Mentions [[id:${TARGET}][Target]]
the mentioning row's note
*** Target
${drawer(TARGET)}*** Journal entry
:PROPERTIES:
:mood: calm
:END:
`

// The outline's shape, with every row's property drawer taken out (docs/plans/row-ids-and-times.md).
const org = (ws: Workspace) => withoutPropertyDrawers(workspaceText(ws.dir))

function row(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key]', {
      // A row ending in a pill keeps a zero-width space after it for the caret.
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}\u200B?$`) }),
    })
    .first()
}

const text = (page: Page, title: string) => row(page, title).locator('.block-editor-input').first()
const noteOf = (page: Page, title: string) => row(page, title).locator('.block-note')

/** What has focus: a note, a row's text, the title. */
function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    if (!a || a === document.body) return 'body'
    if (a.classList.contains('block-note')) return `note:${(a as HTMLTextAreaElement).value}`
    if (a.classList.contains('hoist-title')) return `title:${a.textContent ?? ''}`
    if (a.classList.contains('block-editor-input')) return `row:${(a.textContent ?? '').replace(/\u200B/g, '')}`
    return a.tagName
  })
}

async function withNotes(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(NOTES)
  try {
    await gotoSection(ws.page, 'Notebook')
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

async function openNoteOn(page: Page, title: string) {
  await text(page, title).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Alt+Enter')
  await expect.poll(() => focused(page)).toMatch(/^note:/)
}

test('Alt+Enter opens a note, saved as body text under the row, kept across a restart', async () => {
  await withNotes(async (page, ws) => {
    await openNoteOn(page, 'Plain row')
    // A line that would read as a heading goes into the file comma-escaped.
    await page.keyboard.type('* a first note', { delay: 20 })
    await page.keyboard.press('Escape')
    expect(await focused(page)).toBe('row:Plain row')
    await expect.poll(() => org(ws)).toContain('*** Plain row\n,* a first note\n*** Parent row')

    const reopened = await ws.reopen()
    await gotoSection(reopened, 'Notebook')
    await expect(noteOf(reopened, 'Plain row')).toHaveValue('* a first note')
  })
})

test('a note shows on a collapsed row', async () => {
  await withNotes(async (page) => {
    await expect(noteOf(page, 'Parent row')).toHaveValue('wraps a note already')
    await expect(row(page, 'Child row')).toHaveCount(0)
  })
})

test('Alt+Enter goes back to the row, and ArrowDown at the end reaches the next row', async () => {
  await withNotes(async (page) => {
    await openNoteOn(page, 'Parent row')
    expect(await focused(page)).toBe('note:wraps a note already')
    await page.keyboard.press('Alt+Enter')
    expect(await focused(page)).toBe('row:Parent row')

    await page.keyboard.press('Alt+Enter')
    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('row:Mentions Target')
  })
})

test('Enter in a note makes a new row below, and never a line break', async () => {
  await withNotes(async (page, ws) => {
    await openNoteOn(page, 'Parent row')
    await page.keyboard.type(' plus', { delay: 20 })
    await page.keyboard.press('Enter')
    // The row is made asynchronously, and takes the caret when it mounts.
    await expect.poll(() => focused(page)).toBe('row:')
    await page.keyboard.type('the new row', { delay: 20 })
    await expect(noteOf(page, 'Parent row')).toHaveValue('wraps a note already plus')
    await expect.poll(() => org(ws)).toContain(
      '*** Parent row\nwraps a note already plus\n**** Child row\n*** the new row\n*** Mentions',
    )
  })
})

test('Enter in a title\'s note makes a first row under it', async () => {
  await withNotes(async (page) => {
    await row(page, 'Parent row').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Parent row')
    await page.locator('.hoist-title').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Alt+Enter')
    await page.keyboard.press('Enter')
    // The row is made asynchronously, and takes the caret when it mounts.
    await expect.poll(() => focused(page)).toBe('row:')
    await expect(page.locator('.outline-item-row .block-editor-input')).toHaveText(['', 'Child row'])
  })
})

// Seen on a note loaded with the outline: emptied, it stayed as a blank
// editor, because the row fell back to the note the list was loaded with.
test('a note loaded from the file, emptied, goes away', async () => {
  await withNotes(async (page, ws) => {
    await noteOf(page, 'Parent row').click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Escape')
    await expect(noteOf(page, 'Parent row')).toHaveCount(0)
    await expect.poll(() => org(ws)).toContain('*** Parent row\n**** Child row')
  })
})

test('Backspace in an empty note removes it', async () => {
  await withNotes(async (page, ws) => {
    await openNoteOn(page, 'Plain row')
    await expect(noteOf(page, 'Plain row')).toHaveCount(1)
    await page.keyboard.press('Backspace')
    expect(await focused(page)).toBe('row:Plain row')
    await expect(noteOf(page, 'Plain row')).toHaveCount(0)
    await expect.poll(() => org(ws)).toContain('*** Plain row\n*** Parent row')
  })
})

test('undo takes a note back', async () => {
  await withNotes(async (page, ws) => {
    await openNoteOn(page, 'Plain row')
    await page.keyboard.type('undo me', { delay: 20 })
    await page.keyboard.press('Escape')
    await expect.poll(() => org(ws)).toContain('*** Plain row\nundo me\n')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(noteOf(page, 'Plain row')).toHaveCount(0)
    await expect.poll(() => org(ws)).toContain('*** Plain row\n*** Parent row')
  })
})

test('the menu adds a note, and edits one', async () => {
  await withNotes(async (page) => {
    await text(page, 'Parent row').click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Edit note' })).toBeVisible()
    await page.keyboard.press('Escape')

    await text(page, 'Plain row').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Add note' }).click()
    await expect.poll(() => focused(page)).toBe('note:')
  })
})

test('a value cell has no note', async () => {
  await withNotes(async (page) => {
    await row(page, 'Journal entry').locator('.outline-item-bullet').first().click()
    const value = page.locator('.property-field-values .block-editor-input', { hasText: 'calm' }).first()
    await expect(value).toBeVisible()
    await value.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Alt+Enter')
    await page.waitForTimeout(300)
    await expect(page.locator('.property-table .block-note')).toHaveCount(0)
  })
})

test('the hoisted title shows the note, and takes Alt+Enter', async () => {
  await withNotes(async (page, ws) => {
    await row(page, 'Parent row').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Parent row')
    await expect(page.locator('.block-note--title')).toHaveValue('wraps a note already')

    await page.locator('.hoist-title').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => focused(page)).toBe('note:wraps a note already')
    await page.keyboard.type(', and more', { delay: 20 })
    await page.keyboard.press('Escape')
    expect(await focused(page)).toBe('title:Parent row')
    await expect.poll(() => org(ws)).toContain('*** Parent row\nwraps a note already, and more\n')
  })
})

test("a references entry shows the mentioning row's note", async () => {
  await withNotes(async (page) => {
    await row(page, 'Target').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Target')
    // Target has no note of its own.
    await expect(page.locator('.block-note--title')).toHaveCount(0)
    await expect(noteOf(page, 'Mentions Target')).toHaveValue("the mentioning row's note")
  })
})

// A task's note starts where its text starts, past the box (the Inbox,
// 2026-10-27): with nothing under the row, and with its children open,
// where the guide runs down the note's left.
const TASKS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** The plain row
Then a plain note
*** TODO Task row
Then a task's note
*** TODO Task parent
Then a parent task's note
**** Task child
`

test("a row's note starts where its text starts, past a task's box", async () => {
  const ws = await launchWith(TASKS)
  try {
    const page = ws.page
    await gotoSection(page, 'Notebook')
    for (const title of ['The plain row', 'Task row', 'Task parent']) {
      const note = noteOf(page, title)
      await expect(note).toBeVisible()
      // Where its text starts: its box, past the padding the guide draws in.
      const box = await note.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return { x: b.x + parseFloat(getComputedStyle(el).paddingLeft), y: b.y }
      })
      const textBox = present(await text(page, title).boundingBox())
      expect(Math.abs(box.x - textBox.x), title).toBeLessThan(0.5)
      // And by ink: the note's first letter against the row's, both a T.
      const noteInk = await inkIn(page, { x: box.x - 3, y: box.y, width: 12, height: 14 })
      const rowInk = await textInk(page, text(page, title), 'T')
      expect(noteInk, title).not.toBeNull()
      expect(Math.abs(present(noteInk).left - rowInk.left), title).toBeLessThan(0.75)
    }
  } finally {
    await ws.close()
  }
})
