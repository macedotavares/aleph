// Inline emphasis (E1, docs/plans/inline-emphasis.md) in the packaged app:
// a closing marker typed makes it, the shortcuts make and unmake it, the
// file holds Org's markup, and a reopen draws it again.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('ie000000-0000-4000-a000-000000000001')}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)

test('a closing marker typed, and the shortcuts, make emphasis Org reads', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^Notes/ }).first()
    await row.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' see *bold* after', { delay: 30 })
    await expect(row.locator('.em-bold')).toHaveText('bold')
    await expect.poll(() => readOrg(ws)).toContain('*** Notes see *bold* after\n')

    // Cmd+I on the word "after", selected from its end.
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('ControlOrMeta+i')
    await expect(row.locator('.em-italic')).toHaveText('after')
    await expect.poll(() => readOrg(ws)).toContain('*** Notes see *bold* /after/\n')

    // Cmd+U at the caret, at the italic word's end, then typing: what is
    // typed takes the styles before the caret, and the underline.
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ControlOrMeta+u')
    await page.keyboard.type('!', { delay: 30 })
    await expect.poll(() => readOrg(ws)).toContain('*** Notes see *bold* /after\u200b_!_/\n')

    // One undo takes the underline's typing back.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => readOrg(ws)).toContain('*** Notes see *bold* /after/\n')

    // A reopen draws it from the file.
    const again = await ws.reopen()
    await gotoSection(again, 'Notebook')
    const reopened = again.locator('.block-editor-input', { hasText: /^Notes see bold after$/ })
    await expect(reopened.locator('.em-bold')).toHaveText('bold')
    await expect(reopened.locator('.em-italic')).toHaveText('after')
  } finally {
    await ws.close()
  }
})
