// Keep it where it is (docs/plans/keep-plain-copies.md, backlog #63): a
// Library node's Delete dialog keeps the node at its first place, its tags
// and its Library entry gone, its rows, links and mentions kept, and leaves
// a copy with copies of its rows at each other place. Undo puts it back.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const DUNE = 'ab000000-0000-4000-a000-000000000031'
const CHAPTER = 'ab000000-0000-4000-a000-000000000032'

// Dune, tagged book, stands on the Notebook and under Reading list, holds a
// row of its own, and a row mentions it.
const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Dune  :book:
${drawer(DUNE)}**** First chapter
${drawer(CHAPTER)}*** Reading list
**** [[id:${DUNE}][Dune]]
*** see [[id:${DUNE}][Dune]] here
*** Ideas
** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** book
`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const menuItem = (page: Page, label: string) => page.locator('.block-context-menu-item', { hasText: label })
const libraryPart = (text: string) => text.slice(text.indexOf('** Library\n'), text.indexOf('** Tags\n'))

test('Keep it where it is keeps the node on its first place, untagged and out of the Library, with a copy at its other place; undo puts it back', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    // Filed in the Library by its tag, and written there in full, before anything happens.
    await expect.poll(() => libraryPart(org(ws.dir))).toContain('*** Dune  :book:\n')
    const before = org(ws.dir)

    await gotoSection(page, 'Library')
    await page
      .locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input, .pill-widget', { hasText: /^Dune\u200B?$/ }) })
      .first()
      .click({ button: 'right' })
    await menuItem(page, 'Delete block').click()
    const dialog = page.locator('.confirm-dialog')
    await expect(dialog.locator('.confirm-body')).toContainText('Keep it where it is keeps each mention’s link.')
    await dialog.getByRole('button', { name: 'Keep it where it is' }).click()

    // Out of the Library; the node keeps its id, its row and its mention,
    // with no tag; Reading list holds a copy of it and of its row.
    await expect.poll(() => libraryPart(org(ws.dir))).not.toContain('Dune')
    const after = org(ws.dir)
    expect(after).toContain(`*** Dune\n**** First chapter\n*** Reading list\n**** Dune\n***** First chapter\n*** see [[id:${DUNE}][Dune]] here\n`)
    expect(workspaceText(ws.dir)).toContain(`:ID: ${DUNE}`)
    expect(workspaceText(ws.dir)).toContain(`:ID: ${CHAPTER}`)
    expect(after).not.toContain(':book:')

    // The page shows the node, its copy and the mention.
    await gotoSection(page, 'Notebook')
    const main = page.locator('.app-main:not(.app-main--side)')
    // The page shows the node itself, its id kept, Reading list and the
    // mention, its link kept.
    await expect(main.locator(`.outline-item-row[data-row-block-id="${DUNE}"]`)).toHaveCount(1)
    await expect(main.locator('.outline-item-row').filter({ has: page.locator('.inline-link', { hasText: 'Dune' }) })).toHaveCount(1)
    await expect(main.locator('.block-editor-input', { hasText: /^Reading list$/ })).toHaveCount(1)

    // One undo puts it all back.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})
