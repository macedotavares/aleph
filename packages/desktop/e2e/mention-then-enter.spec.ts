// A node picked from the @ menu, and Enter at once for the next row (backlog #2465). The link's row is a pill as soon as the
// editor shows it, before the window reads the row's list again, and Enter took the row's text from that list: still empty, so
// the link was wiped and its row deleted. The list's answer is held back here, so Enter always comes first.

import { expect, test } from '@playwright/test'
import { heading } from '../test-support/org-headings.js'
import { lineEndKey } from './line-keys.js'
import { gotoSection, launchWith, tapInvokes, workspaceText } from './workspace.js'

const HOST = 'me000000-0000-4000-a000-000000000001'
const KILN = 'me000000-0000-4000-a000-000000000002'
const SHELF = 'me000000-0000-4000-a000-000000000003'
const NOTEBOOK = '00000000-0000-0000-0000-000000000008'

/** "Kiln schedule" stands in two places, so a row that is only a link to it is that node. */
const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', NOTEBOOK) +
  heading(3, 'Plans', HOST) +
  heading(3, 'Shelf', SHELF) +
  heading(4, 'Kiln schedule', KILN) +
  heading(3, 'Studio', 'me000000-0000-4000-a000-000000000004') +
  `**** [[id:${KILN}][Kiln schedule]]\n`

test('a node picked with @ stays when Enter follows at once, with a new row under it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.app-main .block-editor-input[data-block-id="${HOST}"]`).first().click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    const focused = page.locator('.app-main .block-editor-input:focus')
    await expect(focused).toHaveText('')
    await page.keyboard.type('@Kiln', { delay: 20 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Kiln schedule')
    await tapInvokes(ws.app, 'late', { delay: { channels: ['get_child_under', 'get_children', 'read_children_windows'], ms: 600, argsInclude: NOTEBOOK } })
    await page.keyboard.press('Enter')
    await expect(page.locator('.app-main .outline-item-row.is-virtual-pill')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(focused).toHaveText('')
    await page.keyboard.type('Order the glaze')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`\\n\\*\\*\\* \\[\\[ref:${KILN}\\]\\[Kiln schedule\\]\\]\\n\\*\\*\\* Order the glaze\\n`))
  } finally {
    await ws.close()
  }
})
