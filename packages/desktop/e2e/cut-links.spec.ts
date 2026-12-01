// Cut keeps a row's links as copy does (A3): the clipboard holds the
// selection's `[[id:…]]` syntax, the selection goes through the editor's own
// input path (saved, and undone as typing), and a paste lands live. A native
// cut dropped the pill from the clipboard altogether (TASKS.md, Outliner).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'cu000000-0000-4000-a000-000000000001'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Pill target
${drawer(TARGET)}*** call [[id:${TARGET}][Pill target]] today
${drawer('cu000000-0000-4000-a000-000000000002')}*** last
${drawer('cu000000-0000-4000-a000-000000000003')}`

const headings = (dir: string) =>
  workspaceText(dir).split('\n').filter((l) => l.startsWith('*** '))

test('cutting text that holds a pill keeps the link, undoes, and pastes live', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: /^call/ }).click()
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowRight')
    await page.keyboard.press('ControlOrMeta+x')
    await expect
      .poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe(`call [[id:${TARGET}][Pill target]] today`)
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')

    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('.block-editor-input:focus .inline-link')).toHaveText('Pill target')

    await page.locator('.block-editor-input', { hasText: /^last$/ }).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('ControlOrMeta+v')
    await expect(page.locator('.block-editor-input', { hasText: /^last/ }).locator('.inline-link')).toHaveText('Pill target')
    await page.keyboard.press('Escape')
    await expect.poll(() => headings(ws.dir)).toContain(`*** lastcall [[id:${TARGET}][Pill target]] today`)
  } finally {
    await ws.close()
  }
})
