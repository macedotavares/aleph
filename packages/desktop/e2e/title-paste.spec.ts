// A paste into a hoisted title (docs/plans/split-outliner.md, step 1): its
// lines join with spaces and a line that starts the title loses its leading
// spaces (`pasteLines`), so the title stays one line.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-12-04 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Packing list
${drawer('fp000000-0000-4000-a000-000000000001')}**** Tent
`

const title = (page: Page) => page.locator('.hoist-title')

test('a multi-line paste into a title joins its lines with spaces and drops leading spaces', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page
      .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Packing list$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    await expect(title(page)).toHaveText('Packing list')
    await page.waitForTimeout(400)

    await title(page).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await ws.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), ' for the lake\n    and the hills\n\n  at dawn')
    await page.keyboard.press('ControlOrMeta+v')

    // The caret is mid-title, so the first line keeps its space; the lines
    // after it lose theirs, the blank one gives way, and no line break lands.
    await expect(title(page)).toHaveText('Packing list for the lake and the hills at dawn')
    expect(await title(page).evaluate((el) => el.textContent.includes('\n'))).toBe(false)
    await expect.poll(() => workspaceText(ws.dir)).toContain('*** Packing list for the lake and the hills at dawn\n')
    await expect(page.locator('.block-editor-input', { hasText: /^Tent$/ })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
