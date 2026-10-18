// The workspace switcher's rows (filed 2026-09-28): no tooltip with the file's
// path, the open workspace's tick in the remove button's place, and a button
// beside it that shows the file in Finder.

import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchWith } from './workspace.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
`

test('the tick lines up with the remove button, and Show in Finder reveals the file', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    // A second recent workspace, read when the menu opens: a folder of its
    // own, since a second root .org would make the first one ambiguous.
    const other = join(ws.dir, 'other')
    mkdirSync(other)
    writeFileSync(join(other, 'other.org'), ORG, 'utf8')
    const configPath = join(ws.dir, 'userdata', 'config.json')
    const config = JSON.parse(readFileSync(configPath, 'utf8'))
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
    const tick = (await rows.nth(0).locator('.app-menu-check').boundingBox())!
    const cross = (await rows.nth(1).locator('.recent-workspace-forget').boundingBox())!
    expect(tick.x + tick.width / 2).toBeCloseTo(cross.x + cross.width / 2, 0)

    await rows.nth(1).hover()
    const reveal = rows.nth(1).locator('.recent-workspace-reveal')
    await expect(reveal).toHaveCSS('opacity', '1')
    await reveal.click()
    await expect.poll(() => app.evaluate(() => (globalThis as { revealed?: string }).revealed)).toBe(other)
    await expect(page.locator('.workspace-menu')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
