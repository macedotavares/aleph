// A tick on a repeating task (docs/plans/datetime.md, DT3): its date moves
// on, the box stays to do, `:LAST_REPEAT:` records the tick, and one undo
// puts it all back.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO Weekly review
SCHEDULED: <2026-10-02 Fri +1w>
${drawer('tr000000-0000-4000-a000-000000000001')}`

const readOrg = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')

test('a repeating task moves its date on and stays to do; undo puts it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Weekly review$/ }) }).first()
    await row.locator('.task-checkbox').click()
    await expect.poll(() => readOrg(ws)).toContain('SCHEDULED: <2026-10-09 Fri +1w>')
    const text = readOrg(ws)
    expect(text).toContain('*** TODO Weekly review')
    expect(text).not.toContain('CLOSED:')
    expect(text).toMatch(/:LAST_REPEAT: \[\d{4}-\d{2}-\d{2} \w+ \d{2}:\d{2}\]/)
    await expect(row.locator('.task-checkbox')).not.toHaveClass(/is-done/)

    await page.keyboard.press('Meta+z')
    await expect.poll(() => readOrg(ws)).toContain('SCHEDULED: <2026-10-02 Fri +1w>')
    expect(readOrg(ws)).not.toContain(':LAST_REPEAT:')
  } finally {
    await ws.close()
  }
})
