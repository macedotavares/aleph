// An @-mention of a row's own ancestor stays a row holding the link
// (TASKS.md, found 2026-09-29 by the spec audit). It became a clone of the
// ancestor under its own descendant, a cycle a move refuses.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECT = 'ce000000-0000-4000-a000-000000000001'
const FIRST = 'ce000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Projeto Aleph
${drawer(PROJECT)}**** first step
${drawer(FIRST)}`

test('mentioning the parent a row sits under leaves a row with a link', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    // The project loads collapsed: open it.
    const first = page.locator('.block-editor-input', { hasText: /^first step$/ })
    if (!(await first.isVisible())) {
      await page
        .locator('.outline-item-row')
        .filter({ has: page.locator('.block-editor-input', { hasText: /^Projeto Aleph$/ }) })
        .first()
        .locator('.outline-item-bullet')
        .first()
        .click()
      await page.waitForTimeout(400)
    }
    await first.click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.type('@Projeto', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Projeto Aleph')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    // Leave the row: the blur is where a lone mention becomes a clone.
    await page.locator('.section-title').first().click()
    await page.waitForTimeout(1500)

    // The mention row under the project is a row with a link, no pill.
    const project = page.locator('.outline-item').filter({ has: page.locator('.block-editor-input', { hasText: /^Projeto Aleph$/ }) }).first()
    await expect(project.locator('.outline-item-children .pill-widget')).toHaveCount(0)
    await expect(project.locator('.outline-item-children .inline-link', { hasText: 'Projeto Aleph' })).toHaveCount(1)
    // And the file holds it as a block of its own, under the project.
    const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(org).toMatch(new RegExp(`\\*\\*\\*\\* \\[\\[(id|ref):${PROJECT}\\]\\[Projeto Aleph\\]\\]\\n:PROPERTIES:`))
  } finally {
    await ws.close()
  }
})
