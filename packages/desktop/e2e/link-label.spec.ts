// Right-click a link pill → "Edit label" (O2, [151]). A label that differs
// from the target's text is custom, so renaming the target leaves it alone;
// an empty label goes back to the target's text.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import type { Page } from 'playwright'
import { drawer } from '../test-support/org-headings.js'

const DUNE = 'aa000000-0000-4000-a000-000600000001'

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Dune
${drawer(DUNE)}*** Read [[id:${DUNE}][Dune]] next
`

const org = (dir: string) => workspaceText(dir)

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
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' (1965)')
    await page.mouse.click(1200, 900)
    await expect.poll(() => org(ws.dir)).toContain('*** Dune (1965)')
    expect(org(ws.dir)).toContain(`[[id:${DUNE}][the book]]`)

    // Empty goes back to the target's text, which tracks renames again.
    await editLabel(page, '')
    await expect(pill(page)).toHaveText('Dune (1965)')
    expect(org(ws.dir)).toContain(`[[id:${DUNE}][Dune (1965)]]`)

    // Undo restores the custom label.
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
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
${drawer(Q1)}*** See [[id:${Q1}][Q1 [draft]\u200b]] today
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
    expect(org(ws.dir)).toContain(`*** See [[id:${Q1}][v2 [final]\u200b]] today`)
  } finally {
    await ws.close()
  }
})

// Remove link on a link to a node (#2217): what the pill read stays as text,
// and the node stays where it is, whatever else names it.
test('Remove link leaves a pill’s label as text, the node where it stands, and ⌘Z brings the link back', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editLabel(page, 'the book')
    await pill(page).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Remove link' }).click()
    const row = page.locator('.block-editor-input', { hasText: /^Read/ }).first()
    await expect(row).toHaveText('Read the book next')
    await expect(row.locator('.inline-link')).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toContain('*** Read the book next\n')
    // The node the link named is still in the Library, with its own heading: nothing trashed it.
    expect(org(ws.dir)).toContain('*** Dune\n')
    expect(org(ws.dir)).toContain(DUNE)
    await expect(page.locator('.block-editor-input', { hasText: /^Dune$/ }).first()).toBeVisible()
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain(`*** Read [[id:${DUNE}][the book]] next`)
  } finally {
    await ws.close()
  }
})

test('Remove link on a node only that link named keeps the node in the Library', async () => {
  const ORPHAN = 'aa000000-0000-4000-a000-000600000002'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ask [[id:${ORPHAN}][Margaret]] about it
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Margaret
${drawer(ORPHAN)}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.block-editor-input .inline-link[data-link-id="${ORPHAN}"]`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Remove link' }).click()
    await expect.poll(() => org(ws.dir)).toContain('*** Ask Margaret about it\n')
    await gotoSection(page, 'Library')
    await expect(page.locator('.block-editor-input', { hasText: /^Margaret$/ })).toBeVisible()
    expect(org(ws.dir)).toContain(ORPHAN)
  } finally {
    await ws.close()
  }
})
