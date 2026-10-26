// Undoing a Tab under a clone puts the place back as it was (TASKS.md,
// found 2026-09-29 by U3a's drop test). The node's own placement came back
// as a reference, `[[ref:…]]` in the file where it had been `[[id:…]]`.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { CLONE_ROW, gotoSection, launchWith, type Workspace } from './workspace.js'

const ANTONIO = 'a1000000-0000-4000-a000-0000000000c1'
const org = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')

test('Tab under a clone, then undo: the place is the node\'s own again', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const coisas = page.locator('.block-editor-input', { hasText: /^coisas$/ })
    if (!(await coisas.isVisible())) {
      await page
        .locator('.outline-item-row')
        .filter({ has: page.locator('.block-editor-input', { hasText: /^mais coisas$/ }) })
        .first()
        .locator('.outline-item-bullet')
        .first()
        .click()
      await page.waitForTimeout(400)
    }
    await expect.poll(() => org(ws)).toContain(`**** [[id:${ANTONIO}][António]]\n`)

    await coisas.click()
    await page.keyboard.press('Tab')
    // Under the clone the place becomes a wrapper, a block holding the link.
    await expect.poll(() => org(ws)).toMatch(new RegExp(`\\*\\*\\*\\* \\[\\[id:${ANTONIO}\\]\\[António\\]\\]\\n:PROPERTIES:`))

    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws)).toContain(`**** [[id:${ANTONIO}][António]]\n`)
    expect(org(ws)).not.toContain(`[[ref:${ANTONIO}]`)
  } finally {
    await ws.close()
  }
})

const STAMP = '[2026-10-26 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LARA = 'a1000000-0000-4000-a000-0000000000d1'
const WRAPPER = 'a1000000-0000-4000-a000-0000000000d2'

/** Lara's wrapper stands on Home, with a row of its own, and on Elsewhere too. */
const WRAPPER_TWICE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
**** [[id:${LARA}][Lara]]
${drawer(WRAPPER)}***** a row of its own
*** Elsewhere
**** [[id:${WRAPPER}][Lara]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Lara
${drawer(LARA)}`

const editorOf = (page: Page, text: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()

test('a wrapper that stands elsewhere too stays there when its last row leaves it here', async () => {
  const ws = await launchWith(WRAPPER_TWICE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    // Notes and the wrapper in it open, the wrapper's own row in view. The
    // wrapper's row is a pill, found by its block.
    const notes = page.locator('.outline-item-row').filter({ has: editorOf(page, 'Notes') }).first()
    const wrapper = page.locator(`.outline-item-row[data-row-block-id="${WRAPPER}"]`).first()
    if (!(await wrapper.isVisible())) {
      await notes.locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
    }
    if (!(await editorOf(page, 'a row of its own').isVisible())) {
      await wrapper.locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
    }
    await editorOf(page, 'a row of its own').click()
    await page.keyboard.press('Shift+Tab')
    await page.waitForTimeout(1500)
    // The wrapper keeps its heading (filed in the Library, with two places),
    // and Notes and Elsewhere their places of it.
    const text = org(ws)
    expect(text).toContain(`:ID: ${WRAPPER}`)
    const placeUnder = (title: string) =>
      new RegExp(`\\*\\*\\* ${title}\\n(:PROPERTIES:\\n[^*]*:END:\\n)?\\*\\*\\*\\* \\[\\[id:${WRAPPER}\\]`)
    expect(text).toMatch(placeUnder('Notes'))
    expect(text).toMatch(placeUnder('Elsewhere'))
  } finally {
    await ws.close()
  }
})
