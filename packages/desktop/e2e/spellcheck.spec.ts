// Spellcheck in what you write (the design of 2026-10-08): off by
// default, a switch in Settings › Appearance that reaches every content
// editor at once (a row, its note, a hoisted title) and is kept on this
// machine; code stays unchecked.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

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
    const row = (page: typeof ws.page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
    const editor = (page: typeof ws.page, id: string) => row(page, id).locator('.block-editor-input').first()
    let { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'false')
    await expect(page.locator('textarea').first()).toHaveAttribute('spellcheck', 'false')

    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await page.getByRole('switch', { name: 'Spellcheck' }).click()
    await page.keyboard.press('Escape')
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'true')
    await expect(page.locator('textarea').first()).toHaveAttribute('spellcheck', 'true')
    // Code is never checked.
    await expect(editor(page, CODE)).toHaveAttribute('spellcheck', 'false')

    // A hoisted title takes it too.
    await row(page, PLAN).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveAttribute('spellcheck', 'true')

    // The window's tab comes back on the page it showed, the title checked.
    page = await ws.relaunch()
    await expect(page.locator('.hoist-title')).toHaveAttribute('spellcheck', 'true')
    await page.locator('.app-main .breadcrumb-bar .crumb').first().click()
    await expect(editor(page, PLAN)).toHaveAttribute('spellcheck', 'true')
  } finally {
    await ws.close()
  }
})
