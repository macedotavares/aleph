// Spellcheck in what you write (Miguel's design of 2026-10-08): off by
// default, a switch in Settings › Appearance that reaches every content
// editor at once (a row, its note, a hoisted title) and is kept on this
// machine; code stays unchecked.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PLAN = 'sc000000-0000-4000-a000-000000000001'
const CODE = 'sc000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plan the trip
${drawer(PLAN)}A note about the trip
*** Snippet
${drawer(CODE, ':KIND: code\n')}#+begin_src js
const a = 1
#+end_src
`

test('the editors check spelling only once the switch is on, and keep it across a relaunch', async () => {
  const ws = await launchWith(ORG)
  try {
    const row = (page: typeof ws.page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
    const editor = (page: typeof ws.page, id: string) => row(page, id).locator('.block-editor-input').first()
    let { page } = ws
    await gotoSection(page, 'Home')
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'false')
    await expect(page.locator('textarea').first()).toHaveAttribute('spellcheck', 'false')

    await page.keyboard.press('Meta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    const field = page.locator('.settings-field', { has: page.locator('.settings-field-label', { hasText: 'Spellcheck' }) })
    await field.locator('.segmented-option', { hasText: 'On' }).click()
    await page.keyboard.press('Escape')
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'true')
    await expect(page.locator('textarea').first()).toHaveAttribute('spellcheck', 'true')
    // Code is never checked.
    await expect(editor(page, CODE)).toHaveAttribute('spellcheck', 'false')

    // A hoisted title takes it too.
    await row(page, PLAN).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveAttribute('spellcheck', 'true')

    page = await ws.relaunch()
    await gotoSection(page, 'Home')
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'true')
  } finally {
    await ws.close()
  }
})
