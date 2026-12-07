// The @ menu's order (the look of 2026-10-10): the node named what was
// typed leads, above rows edited later that mention it. "Clara Nogueira" sat
// third, under two tasks about her, since the pickers listed newest edit
// first alone.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const OLD = '[2026-09-01 Tue 09:00]'
const NEW = '[2026-10-09 Fri 18:00]'
const drawer = (id: string, created: string, updated: string) =>
  `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n:UPDATED: ${updated}\n:END:\n`
const NOTE = 'mo000000-0000-4000-a000-000000000001'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001', OLD, OLD)}** Home
${drawer('00000000-0000-0000-0000-000000000008', OLD, OLD)}*** o email sobre a
${drawer(NOTE, OLD, OLD)}*** Casa
${drawer('mo000000-0000-4000-a000-000000000010', OLD, OLD)}**** Marcar a limpeza de pele da Clara Nogueira (prenda)  :tarefa:
${drawer('mo000000-0000-4000-a000-000000000002', NEW, NEW)}**** Comprar prenda para a Clara Nogueira  :tarefa:
${drawer('mo000000-0000-4000-a000-000000000003', NEW, NEW)}*** Clara Nogueira  :pessoa:
${drawer('mo000000-0000-4000-a000-000000000004', OLD, OLD)}** Library
${drawer('00000000-0000-0000-0000-000000000002', OLD, OLD)}`

test('the node named what was typed leads the @ menu', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${NOTE}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @Clara Nogueira', { delay: 20 })
    const items = page.locator('.mention-autocomplete-item')
    await expect(items).toHaveCount(3)
    const titles = await items.allTextContents()
    expect(present(titles[0]).startsWith('Clara Nogueira'), JSON.stringify(titles)).toBe(true)
  } finally {
    await ws.close()
  }
})
