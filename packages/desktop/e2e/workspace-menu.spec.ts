// The workspace switcher's rows (filed 2026-09-28): no tooltip with the file's
// path, the open workspace's tick in the remove button's place, and a button
// beside it that shows the file in Finder.

import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FLUENT_ICONS } from '../src/assets/icons/fluent-icons.js'
import { elementInk } from './ink.js'
import { launchWith, writeWorkspaceText } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const { drawer } = madeAt(STAMP)
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
`

test('the tick lines up with the remove button, and Show in Finder reveals the file', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    // A second recent workspace, read when the menu opens: a folder of its
    // own, inside the first, which its load leaves out.
    const other = join(ws.dir, 'other')
    mkdirSync(other)
    writeWorkspaceText(other, ORG)
    const configPath = join(ws.dir, 'userdata', 'config.json')
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as { workspaceDir: string }
    writeFileSync(configPath, JSON.stringify({ ...config, recentWorkspaces: [config.workspaceDir, other] }), 'utf8')
    // Finder stays shut: the main process records the call.
    await app.evaluate(({ shell }) => {
      shell.showItemInFolder = (p: string) => { (globalThis as { revealed?: string }).revealed = p }
    })

    const trigger = page.locator('.sidebar-workspace-trigger')
    expect(await trigger.getAttribute('title')).toBeNull()
    await trigger.click()
    const rows = page.locator('.recent-workspace')
    await expect(rows).toHaveCount(2)
    const titles = await page.locator('.workspace-menu [title]').evaluateAll(els => els.map(e => e.getAttribute('title')))
    expect(titles.filter(t => t?.includes('/'))).toEqual([])

    // The menu grows from its anchor (`aleph-pop`): measured mid-growth, the
    // two boxes come from two frames of it and stand a few pixels apart.
    await page.locator('.workspace-menu').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    const tick = present(await rows.nth(0).locator('.app-menu-check').boundingBox())
    const cross = present(await rows.nth(1).locator('.recent-workspace-forget').boundingBox())
    expect(tick.x + tick.width / 2).toBeCloseTo(cross.x + cross.width / 2, 0)

    await rows.nth(1).hover()
    const reveal = rows.nth(1).locator('.recent-workspace-reveal')
    await expect(reveal).toHaveCSS('opacity', '1')
    // It draws the looking glass (the folder is Open…'s), its ink centred on
    // the remove button's, in both themes.
    expect(await reveal.locator('path').getAttribute('d')).toBe(FLUENT_ICONS.search[16].regular[0])
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.locator('.workspace-menu').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const glass = await elementInk(page, reveal.locator('.icon'), 0)
      const dismiss = await elementInk(page, rows.nth(1).locator('.recent-workspace-forget .icon'), 0)
      // The buttons stand side by side: each mark's ink sits at the centre of
      // its own button across, and the two share a centre down.
      const gb = present(await reveal.boundingBox())
      const db = present(await rows.nth(1).locator('.recent-workspace-forget').boundingBox())
      const mid = (i: { left: number; right: number }) => (i.left + i.right) / 2
      const midY = (i: { top: number; bottom: number }) => (i.top + i.bottom) / 2
      expect(Math.abs(mid(glass) - (gb.x + gb.width / 2))).toBeLessThanOrEqual(0.75)
      expect(Math.abs(mid(dismiss) - (db.x + db.width / 2))).toBeLessThanOrEqual(0.75)
      expect(Math.abs(midY(glass) - midY(dismiss))).toBeLessThanOrEqual(0.75)
    }
    await reveal.click()
    await expect.poll(() => app.evaluate(() => (globalThis as { revealed?: string }).revealed)).toBe(other)
    await expect(page.locator('.workspace-menu')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
