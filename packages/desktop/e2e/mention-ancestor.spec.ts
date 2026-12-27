// An @-mention of a row's own ancestor stays a row holding the link
// (TASKS.md, found 2026-09-29 by the spec audit). It became a clone of the
// ancestor under its own descendant, a cycle a move refuses. A mention is a
// place, so the ancestor then has two and the Library files it, leaving a
// link to it where it was (backlog #2114).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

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
    const errors: Error[] = []
    page.on('pageerror', (e) => errors.push(e))
    await gotoSection(page, 'Notebook')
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
    }
    await first.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    // Typing waits for the new row to take the caret, or it lands in the old one.
    const caret = page.locator('.block-editor-input:focus')
    await expect(caret).toHaveText('')
    await page.keyboard.type('@Projeto', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Projeto Aleph')
    await page.keyboard.press('Enter')
    // The blur waits for the link to be written into the row.
    await expect(caret.locator(`.inline-link[data-link-id="${PROJECT}"]`)).toHaveText('Projeto Aleph')
    // Leave the row: the blur is where a lone mention is judged.
    await page.locator('.section-title').first().click()

    // The filing follows the save, so the wait is for the file to hold the
    // project as a page of the Library, its rows under it and the mention a
    // block of its own among them.
    await expect.poll(() => workspaceText(ws.dir)).toMatch(
      new RegExp(
        `\\*\\* Library\\n[\\s\\S]*\\*\\*\\* Projeto Aleph\\n:PROPERTIES:\\n:ID: ${PROJECT}\\n[\\s\\S]*` +
          `\\*\\*\\*\\* first step\\n:PROPERTIES:\\n:ID: ${FIRST}\\n[\\s\\S]*` +
          `\\*\\*\\*\\* \\[\\[(id|ref):${PROJECT}\\]\\[Projeto Aleph\\]\\]\\n:PROPERTIES:`,
      ),
    )
    // Home keeps a link to where it went.
    expect(workspaceText(ws.dir)).toMatch(new RegExp(`\\n\\*\\*\\* \\[\\[id:${PROJECT}\\]\\[Projeto Aleph\\]\\]\\n\\*\\* Library\\n`))

    // In the Library, the mention row under the project is a row with a link, no pill.
    await gotoSection(page, 'Library')
    const project = page.locator(`.outline-item:has(> .outline-item-row[data-row-block-id="${PROJECT}"])`)
    await project.locator('.outline-item-bullet').first().click()
    await expect(project.locator('.outline-item-children .block-editor-input', { hasText: /^first step$/ })).toHaveCount(1)
    await expect(project.locator('.outline-item-children .inline-link', { hasText: 'Projeto Aleph' })).toHaveCount(1)
    await expect(project.locator('.outline-item-children .pill-widget')).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await ws.close()
  }
})
