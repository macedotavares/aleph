// An edit in Aleph keeps what Emacs wrote into the file
// (docs/plans/emacs-org-file.md, changes 1–3): the preamble, the planning
// line, a LOGBOOK drawer, and a drawer Emacs indented, which comes back at
// column zero with its id.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const PLAN = 'ef000000-0000-4000-a000-0000000000f1'

const SOURCE = `#+title: Notes
#+startup: overview

* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** TODO Water the plants
SCHEDULED: <2026-09-29 Tue +1w>
:LOGBOOK:
- Note taken on [2026-09-28 Mon 08:00] \\\\
  moved to the balcony
:END:
*** See [[id:${PLAN}][the plan]]
*** The plan
   DEADLINE: <2026-10-01 Thu>
   :PROPERTIES:
   :ID: ${PLAN}
   :CREATED: ${STAMP}
   :END:
`

test('a save after an edit keeps the preamble, the planning lines and the LOGBOOK', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const alpha = page.locator('.outline-item-row .block-editor-input', { hasText: /^Alpha$/ }).first()
    await alpha.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' beta')
    await page.keyboard.press('Escape')
    const file = () => workspaceText(ws.dir)
    await expect.poll(file, { timeout: 10_000 }).toContain('*** Alpha beta\n')

    const text = file()
    expect(text.startsWith('#+title: Notes\n#+startup: overview\n\n* Root\n')).toBe(true)
    // The row's property drawer sits between the planning line and the
    // LOGBOOK, which is note text: compare the shape without it.
    expect(withoutPropertyDrawers(text)).toContain(
      '*** TODO Water the plants\nSCHEDULED: <2026-09-29 Tue +1w>\n:LOGBOOK:\n' +
        '- Note taken on [2026-09-28 Mon 08:00] \\\\\n  moved to the balcony\n:END:\n',
    )
    // Its drawer as it was, with no :UPDATED: line, which a save writes only
    // when it says another minute than :CREATED: (EA12c).
    expect(text).toContain(`*** The plan\nDEADLINE: <2026-10-01 Thu>\n:PROPERTIES:\n:ID: ${PLAN}\n:CREATED: ${STAMP}\n:END:\n`)
  } finally {
    await ws.close()
  }
})
