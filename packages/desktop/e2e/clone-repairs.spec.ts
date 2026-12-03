// A row that is one link and nothing else loads as a clone
// (docs/plans/sole-link-wrappers-at-load.md). A report of 2026-10-02: a
// pill followed by spaces looked like a clone, yet expanding it showed
// nothing and hoisting it showed a link as the title, until a save and a
// second load. Here the row comes from the file, as an edit outside Aleph
// writes it: a drawer of its own, the link ending its line. Spaces after
// the link are trimmed at load since 2026-10-04 (clone-repairs.test.ts).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ANA = 'cs000000-0000-4000-a000-000000000001'
const ROW = 'cs000000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana
${drawer(ANA)}**** what Ana knows
*** Meeting
**** [[id:${ANA}][Ana]]
${drawer(ROW)}`

test('a sole-link row from the file is a clone: it expands to the node and hoists the node', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first()
    const row = meeting.locator(`.outline-item-row[data-row-block-id="${ANA}"]`).first()
    if (!(await row.isVisible())) await meeting.locator('.outline-item-bullet').first().click()
    await expect(row.locator('.clone-pill')).toHaveText('Ana')
    await expect(row.locator('.outline-item-bullet[data-glyph="diamond"]')).toHaveCount(1)

    // Expanding it shows the node's rows.
    await row.locator('.outline-item-bullet').click()
    await expect(meeting.getByText('what Ana knows')).toBeVisible()

    // Hoisting it shows the node, by name.
    await row.locator('.outline-item-bullet').dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Ana')
  } finally {
    await ws.close()
  }
})
