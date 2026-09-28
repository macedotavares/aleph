// Right-click a link pill → "Edit label" (O2, [151]). A label that differs
// from the target's text is custom, so renaming the target leaves it alone;
// an empty label goes back to the target's text.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-25 Thu 09:00]'
const DUNE = 'aa000000-0000-4000-a000-000600000001'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Dune
${drawer(DUNE)}*** Read [[id:${DUNE}][Dune]] next
`

const org = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')

const pill = (page: Page) => page.locator(`.block-editor-input .inline-link[data-link-id="${DUNE}"]`).first()

async function editLabel(page: Page, label: string | null) {
  await pill(page).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
  const field = page.locator('.link-label-editor input')
  await expect(field).toBeFocused()
  if (label === null) {
    await page.keyboard.press('Escape')
  } else {
    await field.fill(label)
    await page.keyboard.press('Enter')
  }
  await expect(page.locator('.link-label-editor')).toHaveCount(0)
  await page.waitForTimeout(1500)
}

test('a pill\'s label is edited from its menu, and survives a rename of the target', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editLabel(page, 'the book')
    await expect(pill(page)).toHaveText('the book')
    expect(org(ws.dir)).toContain(`*** Read [[id:${DUNE}][the book]] next`)

    // Escape keeps what was there.
    await editLabel(page, null)
    await expect(pill(page)).toHaveText('the book')

    // Rename the target: the custom label stays.
    const target = page.locator('.block-editor-input', { hasText: /^Dune$/ }).first()
    await target.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' (1965)')
    await page.mouse.click(1200, 900)
    await page.waitForTimeout(1500)
    expect(org(ws.dir)).toContain('*** Dune (1965)')
    expect(org(ws.dir)).toContain(`[[id:${DUNE}][the book]]`)

    // Empty goes back to the target's text, which tracks renames again.
    await editLabel(page, '')
    await expect(pill(page)).toHaveText('Dune (1965)')
    expect(org(ws.dir)).toContain(`[[id:${DUNE}][Dune (1965)]]`)

    // Undo restores the custom label.
    await page.mouse.click(1200, 900)
    await page.keyboard.press('Meta+z')
    await page.waitForTimeout(2000)
    expect(org(ws.dir)).toContain(`[[id:${DUNE}][the book]]`)
  } finally {
    await ws.close()
  }
})

test('a right-click on a pill opens the menu, and does not navigate', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await pill(page).click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Edit label' })).toBeVisible()
    await expect(page.locator('.block-editor-input', { hasText: /^Read/ })).toBeVisible()
  } finally {
    await ws.close()
  }
})

// docs/plans/link-label-escaping.md: a label holding `]` is written the way
// Org writes one (a zero-width space after the `]`), so it reads whole.
const Q1 = 'aa000000-0000-4000-a000-000600000002'
const BRACKETS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Q1 [draft]
${drawer(Q1)}*** See [[id:${Q1}][Q1 [draft]​]] today
`

test('a label holding a ] shows whole, and keeps its brackets when edited', async () => {
  const ws = await launchWith(BRACKETS)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const q1 = page.locator(`.block-editor-input .inline-link[data-link-id="${Q1}"]`).first()
    await expect(q1).toHaveText('Q1 [draft]')
    const row = page.locator('.block-editor-input', { has: page.locator(`.inline-link[data-link-id="${Q1}"]`) }).first()
    await expect(row).toHaveText(/^See Q1 \[draft\] today/)

    await q1.click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
    await page.locator('.link-label-editor input').fill('v2 [final]')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)

    await expect(q1).toHaveText('v2 [final]')
    expect(org(ws.dir)).toContain(`*** See [[id:${Q1}][v2 [final]​]] today`)
  } finally {
    await ws.close()
  }
})
