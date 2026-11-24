// The arrows through the Tags page keep up (your report, 2026-10-21: "when
// moving the cursor with up/down arrow keys quickly and repeatedly, it
// sometimes hangs on a Fields or Template row and then jumps over the rows
// it was supposed to have gone through"). Leaving a tag's row refreshed the
// whole page though its name hadn't changed, and every row re-read its
// properties and re-rendered the outline at once: 400 to 600 ms a tag. The
// arrows read nothing now.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-21 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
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

    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers
      const g = globalThis as unknown as { reads: number }
      g.reads = 0
      const inner = handlers.get('aleph:invoke')!
      handlers.set('aleph:invoke', (event: unknown, channel: string, args: unknown) => {
        if (channel === 'get_block_properties') g.reads++
        return inner(event, channel, args)
      })
      // Calls made in one tick cross together.
      const many = handlers.get('aleph:invoke_many')!
      handlers.set('aleph:invoke_many', (event: unknown, calls: Array<[string, unknown]>) => {
        for (const [channel] of calls) if (channel === 'get_block_properties') g.reads++
        return many(event, calls)
      })
    })

    await page.locator('.block-editor-input', { hasText: /^alpha$/ }).click()
    // Two stops a tag, its row and its Fields (a drawn Template takes no
    // caret): ten presses from alpha land on zeta, the last.
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown', { delay: 20 })
    await page.waitForTimeout(1200)
    // Before, each tag passed had every row read its properties again.
    expect(await app.evaluate(() => (globalThis as unknown as { reads: number }).reads)).toBe(0)
    await expect(page.locator('.block-editor-input:focus')).toHaveText('zeta')
  } finally {
    await ws.close()
  }
})
