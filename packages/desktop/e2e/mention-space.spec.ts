// A space typed after an @ name stays text after the link (TASKS.md,
// 2026-10-08): the menu spans words, so "@Lúcia Calheiros " and Enter on
// Create made a node named with the space and a label carrying it, and a
// pick dropped the space, so the next word joined the link.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const GASPAR = 'ms000000-0000-4000-a000-000000000001'
const ROW = 'ms000000-0000-4000-a000-000000000002'
const OTHER = 'ms000000-0000-4000-a000-000000000003'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Call
${drawer(ROW)}*** Later
${drawer(OTHER)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Gaspar
${drawer(GASPAR)}`

const org = (dir: string) => workspaceText(dir)

test('the space typed after a new name stays after its link, and the node is named without it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`).first()
    const editor = row.locator('.block-editor-input').first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @Lúcia Calheiros ', { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Create')
    await page.keyboard.press('Enter')
    await expect(editor.locator('.inline-link')).toHaveText('Lúcia Calheiros')
    await page.keyboard.type('vai', { delay: 30 })
    await expect(editor.locator('.inline-link')).toHaveText('Lúcia Calheiros')
    await expect(editor).toHaveText('Call Lúcia Calheiros vai')
    await expect.poll(() => org(ws.dir)).toMatch(/\n\*\*\* Lúcia Calheiros\n/)
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Call \[\[id:[0-9a-f-]+\]\[Lúcia Calheiros\]\] vai\n/)
  } finally {
    await ws.close()
  }
})

test('the space typed after a picked name stays after its link too', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.outline-item-row[data-row-block-id="${OTHER}"]`).first()
    const editor = row.locator('.block-editor-input').first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @Gas', { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Gaspar')
    await page.keyboard.type(' ', { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Gaspar')
    await page.keyboard.press('Enter')
    await page.keyboard.type('vai', { delay: 30 })
    await expect(editor.locator('.inline-link')).toHaveText('Gaspar')
    await expect(editor).toHaveText('Later Gaspar vai')
    await expect.poll(() => org(ws.dir)).toMatch(new RegExp(`\\*\\*\\* Later \\[\\[id:${GASPAR}\\]\\[Gaspar\\]\\] vai\\n`))
  } finally {
    await ws.close()
  }
})
