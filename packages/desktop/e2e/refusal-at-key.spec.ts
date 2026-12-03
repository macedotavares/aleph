// The main process refuses an edit the window already landed at the key
// (docs/test-audit.md, EA4; the window's half is RB10's unit cases): the
// first frame showed the row moved, then the answer says no. The window reads
// its lists again so the rows stand where the main process keeps them, the
// file has nothing of the edit, and the refused step is gone from undo: the
// next Cmd+Z takes the step before it.
//
// The refusal is made by the harness's tap (`tapInvokes`' `refuse`), which
// throws for the next edit before the main process writes anything.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { gotoSection, launchWith, tapInvokes, workspaceText } from './workspace.js'

const STAMP = '[2026-12-03 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Bravo
*** Charlie
*** Delta
*** Echo
`

/** Runs in the page: the open outline as indented lines. */
function readOutline(): string[] {
  const lines: string[] = []
  for (const row of document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id]')) {
    if (getComputedStyle(row).visibility === 'hidden') continue
    let depth = 0
    for (let el = row.parentElement; el; el = el.parentElement) if (el.classList.contains('outline-item-children')) depth++
    const editor = row.querySelector('.block-editor-input, .pill-widget')
    lines.push('  '.repeat(depth) + (editor?.textContent ?? '').replace(/\u200B/g, ''))
  }
  return lines
}

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const exactly = (text: string) => new RegExp(`^${text}\u200B?$`)

async function caretAtEnd(page: Page, text: string): Promise<void> {
  const editor = page
    .locator('.outline-item-row[data-placement-id]')
    .filter({ has: page.locator('.block-editor-input', { hasText: exactly(text) }) })
    .first()
    .locator('.block-editor-input')
    .first()
  await editor.click()
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
  // The caret settles: what the row's next gesture needs is read ahead.
  await page.waitForTimeout(250)
}

test('an edit the main process refuses leaves the window as the file is, and its step out of undo', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await page.waitForTimeout(300)
    const flat = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']
    const home = async () => (await page.evaluate(readOutline)).slice(-flat.length)

    // A first Tab lands: Delta goes under Charlie, in the window and the file.
    await caretAtEnd(page, 'Delta')
    await page.keyboard.press('Tab')
    await expect.poll(async () => (await home()).includes('  Delta')).toBe(true)
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n**** Delta\n*** Echo\n')
    const landed = org(ws.dir)
    const outline = await home()
    expect(outline).toEqual(['Alpha', 'Bravo', 'Charlie', '  Delta', 'Echo'])

    // A second Tab is refused by the main process.
    await tapInvokes(app, 'refusals', { refuse: { channels: ['apply_outline_edit'], times: 1 } })
    await caretAtEnd(page, 'Echo')
    await page.keyboard.press('Tab')
    // The window read its lists again: Echo stands where it did, under Home.
    await expect.poll(home).toEqual(outline)
    await page.waitForTimeout(600)
    expect(await home()).toEqual(outline)
    // Nothing of the refused edit reached the file.
    expect(org(ws.dir)).toBe(landed)

    // The refused step is not in undo: Cmd+Z takes the step before it, so
    // Delta comes out from under Charlie.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(home).toEqual(flat)
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n*** Delta\n*** Echo\n')
    expect(org(ws.dir)).not.toContain('**** ')
  } finally {
    await ws.close()
  }
})
