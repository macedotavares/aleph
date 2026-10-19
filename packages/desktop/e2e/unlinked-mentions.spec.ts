// References' Unlinked mentions (spec §11.14): a row naming the page in
// plain text is listed, and "Link this" turns the words into a link to it.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PAGE = 'um000000-0000-4000-a000-000000000001'
const ROW = 'um000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Lusomar
${drawer(PAGE)}*** Reunião com a Lusomar sobre a loja online
${drawer(ROW)}`

test('Link this turns a plain mention of the page into a link', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Lusomar'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    const row = unlinked.locator(`.outline-item-row[data-row-block-id="${ROW}"]`)
    await row.locator('.references-entry-link-button', { hasText: 'Link this' }).click()
    await expect.poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')).toContain(`Reunião com a [[id:${PAGE}][Lusomar]] sobre a loja online`)
  } finally {
    await ws.close()
  }
})
