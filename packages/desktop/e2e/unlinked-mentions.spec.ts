// References' Unlinked mentions (spec §11.14): a row naming the page in
// plain text is listed, and "Link this" turns the words into a link to it.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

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
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Lusomar'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    const row = unlinked.locator(`.outline-item-row[data-row-block-id="${ROW}"]`)
    await row.locator('.references-entry-link-button', { hasText: 'Link this' }).click()
    await expect.poll(() => workspaceText(ws.dir)).toContain(`Reunião com a [[id:${PAGE}][Lusomar]] sobre a loja online`)
  } finally {
    await ws.close()
  }
})

// A name inside a web address is no mention (01a1fe44-a): "Link this" would
// have broken the address.
const PORTO = 'um000000-0000-4000-a000-000000000011'
const ADDRESS_ROW = 'um000000-0000-4000-a000-000000000012'
const ADDRESS_ONLY = 'um000000-0000-4000-a000-000000000013'

const PORTO_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Porto
${drawer(PORTO)}*** see https://porto.example/guide and Porto
${drawer(ADDRESS_ROW)}*** only https://porto.example/guide
${drawer(ADDRESS_ONLY)}`

test('Link this skips a name inside a web address and leaves the address as written', async () => {
  const ws = await launchWith(PORTO_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PORTO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Porto'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    await expect(unlinked.locator(`.outline-item-row[data-row-block-id="${ADDRESS_ONLY}"]`)).toHaveCount(0)
    const buttons = unlinked.locator('.references-entry-link-button', { hasText: 'Link this' })
    await expect(buttons).toHaveCount(1)
    await buttons.click()
    await expect
      .poll(() => workspaceText(ws.dir))
      .toContain(`see https://porto.example/guide and [[id:${PORTO}][Porto]]`)
    expect(await workspaceText(ws.dir)).toContain('only https://porto.example/guide')
  } finally {
    await ws.close()
  }
})
