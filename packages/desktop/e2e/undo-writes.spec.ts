// An undo or redo of a text step writes its row once (backlog #2353): the
// replay's write, and none from the editor that shows the text put back. The
// writes are counted where the app receives them, at the main process's
// invoke handlers (`tapInvokes`); the activity log leaves a same-text write
// out, so it cannot count these.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { invokedCalls, launchWith, gotoSection, tapInvokes, type Workspace, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Orchard plan
*** Ladder
the first note
`

const WRITES = ['update_block', 'set_block_note', 'apply_outline_edit']
/** Past the 300 ms an editor waits before it saves. */
const AFTER_SAVE = 1000

/** The text writes since the last read, as `channel:text`. */
async function writes(ws: Workspace, seen: { n: number }): Promise<string[]> {
  const calls = (await invokedCalls(ws.app, 'writes')).slice(seen.n)
  seen.n += calls.length
  return calls.map((c) => {
    const args = c.args as { content?: string; note?: string }
    return `${c.channel}:${args.content ?? args.note ?? ''}`
  })
}

async function afterPress(ws: Workspace, page: Page, key: string, seen: { n: number }): Promise<string[]> {
  await page.keyboard.press(key)
  await page.waitForTimeout(AFTER_SAVE)
  return writes(ws, seen)
}

test('an undo and a redo of a row’s text each write it once', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = rowWithText(page, 'Orchard plan').locator('.block-editor-input').first()
    await editor.click()
    await page.keyboard.press(lineEndKey)
    const row = page.locator('.block-editor-input:focus')
    await page.keyboard.type(' for spring')
    await page.waitForTimeout(AFTER_SAVE)
    await tapInvokes(ws.app, 'writes', { record: WRITES })
    const seen = { n: 0 }

    expect(await afterPress(ws, page, 'ControlOrMeta+z', seen)).toEqual(['update_block:Orchard plan'])
    await expect(row).toHaveText('Orchard plan')
    expect(await afterPress(ws, page, 'ControlOrMeta+Shift+z', seen)).toEqual(['update_block:Orchard plan for spring'])
    await expect(row).toHaveText('Orchard plan for spring')
    expect(await afterPress(ws, page, 'ControlOrMeta+z', seen)).toEqual(['update_block:Orchard plan'])

    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(', east side')
    await page.waitForTimeout(AFTER_SAVE)
    expect(await writes(ws, seen)).toEqual(['update_block:Orchard plan, east side'])

    // Undone before its own save went: the typed text goes first, then the undo's.
    await page.keyboard.type(' only')
    expect(await afterPress(ws, page, 'ControlOrMeta+z', seen)).toEqual(['update_block:Orchard plan, east side only', 'update_block:Orchard plan'])
    await expect(row).toHaveText('Orchard plan')
    await expect.poll(() => workspaceText(ws.dir), { timeout: 10_000 }).toMatch(/\*\*\* Orchard plan\n/)
  } finally {
    await ws.close()
  }
})

test('an undo and a redo of a note each write it once', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const note = page.getByRole('textbox', { name: 'Note' }).first()
    await note.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' and more')
    await page.waitForTimeout(AFTER_SAVE)
    // Out of the note, where Cmd+Z is the app's.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(AFTER_SAVE)
    await tapInvokes(ws.app, 'writes', { record: WRITES })
    const seen = { n: 0 }

    expect(await afterPress(ws, page, 'ControlOrMeta+z', seen)).toEqual(['set_block_note:the first note'])
    await expect(note).toHaveValue('the first note')
    expect(await afterPress(ws, page, 'ControlOrMeta+Shift+z', seen)).toEqual(['set_block_note:the first note and more'])
    await expect(note).toHaveValue('the first note and more')
    await expect.poll(() => workspaceText(ws.dir), { timeout: 10_000 }).toContain('the first note and more')
  } finally {
    await ws.close()
  }
})

test('an undo and a redo of a page title’s text each write it once', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Orchard plan').locator('.outline-item-bullet').first().dblclick()
    const title = page.locator('.hoist-title').last()
    await title.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' for spring')
    await page.waitForTimeout(AFTER_SAVE)
    await tapInvokes(ws.app, 'writes', { record: WRITES })
    const seen = { n: 0 }

    expect(await afterPress(ws, page, 'ControlOrMeta+z', seen)).toEqual(['update_block:Orchard plan'])
    await expect(title).toHaveText('Orchard plan')
    expect(await afterPress(ws, page, 'ControlOrMeta+Shift+z', seen)).toEqual(['update_block:Orchard plan for spring'])
    await expect(title).toHaveText('Orchard plan for spring')
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(', east side')
    await page.waitForTimeout(AFTER_SAVE)
    expect(await writes(ws, seen)).toEqual(['update_block:Orchard plan for spring, east side'])
  } finally {
    await ws.close()
  }
})
