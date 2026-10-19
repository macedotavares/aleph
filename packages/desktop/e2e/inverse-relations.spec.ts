// Inverse relations (docs/plans/part-of-and-inverse.md): a node lists what
// points at it under the name the field's definition gives, under its
// Properties, and those holders leave References' "Appears as". The name is
// set on the definition's rows, and written to its drawer as `:INVERSE:`.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const LARDO = 'ie000000-0000-4000-a000-000000000001'
const COMPANY = 'ie000000-0000-4000-a000-000000000011'
const SITE = 'ie000000-0000-4000-a000-000000000013'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Lardo
${drawer(LARDO)}*** Ana
${drawer('ie000000-0000-4000-a000-000000000002', `:company: [[id:${LARDO}][Lardo]]\n`)}*** Rui
${drawer('ie000000-0000-4000-a000-000000000003', `:company: [[id:${LARDO}][Lardo]]\n`)}*** The office
${drawer('ie000000-0000-4000-a000-000000000004', `:site: [[id:${LARDO}][Lardo]]\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** company
${drawer(COMPANY, ':TYPE: search-result\n:MULTI: false\n:INVERSE: People\n')}*** site
${drawer(SITE, ':TYPE: search-result\n:MULTI: false\n')}`

test('a node lists who points at it under the field’s name, and the name is set on the field', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const org = () => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  try {
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${LARDO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Lardo'])
    const people = page.locator('.inverse-relations-section .references-subsection', { hasText: 'People' })
    await expect(people).toBeVisible()
    await expect(people.locator('.block-editor-input', { hasText: /^Ana$/ })).toBeVisible()
    await expect(people.locator('.block-editor-input', { hasText: /^Rui$/ })).toBeVisible()
    // References keeps the field with no name, and no longer lists People's.
    await expect(page.locator('.references-section').last()).toContainText(/Appears as site/i)
    await expect(page.locator('.references-section').last()).not.toContainText(/Appears as company/i)

    // Name the site field on its definition: the office moves to Places.
    await gotoSection(page, 'Properties')
    const site = page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: /^site$/ }) }).first()
    await site.locator('.outline-item-bullet').first().click()
    const input = page.locator('.settings-row-input[aria-label="Listed on the value as"]')
    await expect(input).toBeVisible()
    await input.fill('Places')
    await page.keyboard.press('Enter')
    await expect.poll(org).toMatch(/\*\*\* site\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:INVERSE: Places\n:END:\n/)

    await gotoSection(page, 'Home')
    while (await page.locator('.hoist-title').count() > 0) {
      await page.locator('.breadcrumb-bar .crumb').first().click()
      await page.waitForTimeout(200)
    }
    await page.locator(`.outline-item-row[data-row-block-id="${LARDO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Lardo'])
    const places = page.locator('.inverse-relations-section .references-subsection', { hasText: 'Places' })
    await expect(places.locator('.block-editor-input', { hasText: /^The office$/ })).toBeVisible()
  } finally {
    await ws.close()
  }
})
