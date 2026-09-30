// Undoing a Tab under a clone puts the place back as it was (TASKS.md,
// found 2026-09-29 by U3a's drop test). The node's own placement came back
// as a reference, `[[ref:…]]` in the file where it had been `[[id:…]]`.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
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
