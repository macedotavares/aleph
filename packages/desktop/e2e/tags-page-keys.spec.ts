// The arrows through the Tags page keep up (the report of 2026-10-21: moving the
// cursor with the up and down keys quickly and repeatedly, it sometimes hung
// on a Fields or Template row and then jumped over the rows it should have
// gone through). Leaving a tag's row refreshed the
// whole page though its name hadn't changed, and every row re-read its
// properties and re-rendered the outline at once: 400 to 600 ms a tag. The
// arrows read nothing now.

import { expect, test } from '@playwright/test'
import { gotoSection, invokedCalls, launchWith, tapInvokes } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-21 Wed 09:00]'
const { drawer } = madeAt(STAMP)
const TAGS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta']

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  TAGS.map((t, i) => `*** ${t}\n${drawer(`c2000000-0000-4000-a000-00000000000${i}`)}`).join('')

test('the arrows through open tags read no properties and refresh nothing', async () => {
  const ws = await launchWith(SOURCE)
  const { page, app } = ws
  try {
    await gotoSection(page, 'Tags')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(page.locator('.block-editor-input', { hasText: /^Fields$/ })).toHaveCount(TAGS.length)
    await page.waitForTimeout(800)

    await tapInvokes(app, 'reads', { record: ['get_block_properties'] })

    await page.locator('.block-editor-input', { hasText: /^alpha$/ }).click()
    // Two stops a tag, its row and its Fields (a drawn Template takes no
    // caret): ten presses from alpha land on zeta, the last.
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown', { delay: 20 })
    await page.waitForTimeout(1200)
    // Before, each tag passed had every row read its properties again.
    expect(await invokedCalls(app, 'reads')).toEqual([])
    await expect(page.locator('.block-editor-input:focus')).toHaveText('zeta')
  } finally {
    await ws.close()
  }
})
