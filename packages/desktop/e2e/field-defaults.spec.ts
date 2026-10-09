// A field's default and a system field (FD4, docs/plans/fields.md): a tag
// typed on a row writes its fields' defaults; a Created field shows the
// block's own time and writes nothing.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `df000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ROW = id(1)
const OTHER = id(2)
const STAGE = id(10)
const TODO = id(11)
const DOING = id(12)
const WHEN = id(13)
const NOTE = id(14)
const MADE = id(15)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Write the report', ROW) +
  h(3, 'Already doing', OTHER, `:estado: [[id:${DOING}][doing]]\n`) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'tarefa', id(20)) +
  h(4, 'Fields', id(21), ':KIND: fields\n') +
  `***** [[ref:${STAGE}][estado]]\n` +
  `***** [[ref:${WHEN}][quando]]\n` +
  `***** [[ref:${NOTE}][nota]]\n` +
  `***** [[ref:${MADE}][criado]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'estado', STAGE, `:TYPE: text\n:MULTI: false\n:VALUES: fixed\n:DEFAULT: [[id:${TODO}][to do]]\n`) +
  h(4, 'Options', id(16), ':KIND: options\n') +
  h(5, 'to do', TODO) +
  h(5, 'doing', DOING) +
  h(3, 'quando', WHEN, ':TYPE: date\n:MULTI: false\n:DEFAULT: today\n') +
  h(3, 'nota', NOTE, ':TYPE: text\n:MULTI: false\n:DEFAULT: por ver\n') +
  h(3, 'criado', MADE, ':TYPE: created\n:MULTI: false\n')

const drawerOf = (ws: Workspace, blockId: string) => {
  const text = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  const at = text.indexOf(`:ID: ${blockId}`)
  return text.slice(at, text.indexOf(':END:', at))
}

test("a tag typed on a row writes its fields' defaults, and a Created field shows the block's time", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator('.block-editor-input', { hasText: /^Write the report$/ }).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' #tare', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('tarefa')
    await page.keyboard.press('Enter')
    await expect.poll(() => drawerOf(ws, ROW)).toContain(`:estado: [[id:${TODO}][to do]]`)
    const drawer = drawerOf(ws, ROW)
    expect(drawer).toMatch(/:quando: <\d{4}-\d{2}-\d{2} \w{3}>/)
    // A value is a node, written as its link.
    expect(drawer).toMatch(/:nota: \[\[id:[^\]]+\]\[por ver\]\]/)
    expect(drawer).not.toContain(':criado:')

    // The row's fields: Created reads the block's own time.
    const row = page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`).first()
    await row.locator('.outline-item-bullet').first().click()
    await expect(page.locator(`.property-field-system[data-field-property-id="${MADE}"]`)).toContainText('9 October')

    // Undo takes the tag and the values its defaults wrote.
    await page.keyboard.press('Meta+z')
    await expect.poll(() => drawerOf(ws, ROW)).not.toContain(':estado:')
  } finally {
    await ws.close()
  }
})
