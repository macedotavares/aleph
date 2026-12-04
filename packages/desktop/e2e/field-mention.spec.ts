// A mention into a field value (FD1, docs/plans/fields.md): a pill's menu
// lists the row's fields that accept its node; picking one sets the value,
// one undo step, and the pill stays in the text.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { valueLines } from '../test-support/org-text.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ROW = 'fm000000-0000-4000-a000-000000000001'
const HARTWELL = 'fm000000-0000-4000-a000-000000000002'
const ANA = 'fm000000-0000-4000-a000-000000000003'
const CLIENT = 'fm000000-0000-4000-a000-000000000010'
const SOURCE_SEARCH = 'fm000000-0000-4000-a000-000000000011'
const STAGE = 'fm000000-0000-4000-a000-000000000012'
const OPTIONS = 'fm000000-0000-4000-a000-000000000013'
const ACTIVE = 'fm000000-0000-4000-a000-000000000014'
const ANYONE = 'fm000000-0000-4000-a000-000000000015'
const NOTE = 'fm000000-0000-4000-a000-000000000016'

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, `Rebrand para a [[id:${HARTWELL}][Hartwell]] com [[id:${ANA}][Ana]] e [[id:${ACTIVE}][activo]]  :projeto:`, ROW) +
  h(3, 'Hartwell  :empresa:', HARTWELL) +
  h(3, 'Ana', ANA) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'projeto', 'fm000000-0000-4000-a000-000000000020') +
  h(4, 'Fields', 'fm000000-0000-4000-a000-000000000021', ':KIND: fields\n') +
  `***** [[ref:${CLIENT}][cliente]]\n` +
  `***** [[ref:${STAGE}][estado]]\n` +
  `***** [[ref:${ANYONE}][contacto]]\n` +
  `***** [[ref:${NOTE}][nota]]\n` +
  h(3, 'empresa', 'fm000000-0000-4000-a000-000000000022') +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'cliente', CLIENT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n') +
  h(4, 'Empresas', SOURCE_SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["empresa"]}}\n') +
  h(3, 'estado', STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', OPTIONS, ':KIND: options\n') +
  h(5, 'activo', ACTIVE) +
  h(3, 'contacto', ANYONE, ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n') +
  h(3, 'nota', NOTE, ':TYPE: free\n')

/** A block's values as its Properties outline writes them, `property: title` (docs/plans/fields-as-rows.md). */
const valuesOf = (ws: Workspace, blockId: string) => valueLines(workspaceText(ws.dir), blockId)

test("a pill's menu sets the row's field to its node, and undo takes it back", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const pill = page.locator(`.inline-link[data-link-id="${HARTWELL}"]`).first()
    await pill.click({ button: 'right' })
    const entries = page.locator('.block-context-menu-item')
    await expect(entries.filter({ hasText: /^Set as / })).toHaveText(['Set as cliente', 'Set as contacto'])
    await entries.filter({ hasText: 'Set as cliente' }).click()
    await expect.poll(() => valuesOf(ws, ROW)).toContain(`cliente: [[id:${HARTWELL}][Hartwell]]`)
    // The pill stays.
    await expect(pill).toBeVisible()

    // Nothing to offer once it holds the node.
    await pill.click({ button: 'right' })
    await expect(entries.filter({ hasText: /^Set as / })).toHaveText(['Set as contacto'])
    await page.keyboard.press('Escape')

    await page.locator('.block-editor-input', { hasText: 'Rebrand' }).first().click()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => valuesOf(ws, ROW)).not.toContain('cliente:')
  } finally {
    await ws.close()
  }
})
