// A link to a node this workspace doesn't hold, pasted alone on an empty row (macedotavares/aleph-backlog#2426): the row
// keeps it, and it reaches the file. The write used to be refused, so the row lost the link. Every name is invented.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer, heading } from '../test-support/org-headings.js'

const LAKE = 'fc000000-0000-4000-a000-000000000001'
const GONE = 'fc000000-0000-4000-a000-0000000000ff'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Lake weekend', LAKE)}`

test('a link to a node from elsewhere, pasted alone on a new row, stays there and reaches the file', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.app-main .block-editor-input[data-block-id="${LAKE}"]`).first().click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await ws.app.evaluate(({ clipboard }, text) => {
      void clipboard.writeText(text)
    }, `[[id:${GONE}][Boat hire]]`)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[id:${GONE}][Boat hire]]`)
    // The row takes more words after it, as any row does.
    await page.keyboard.type(' for two')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[id:${GONE}][Boat hire]] for two`)
    await expect(page.locator('.toast')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
