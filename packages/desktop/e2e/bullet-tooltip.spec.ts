// A bullet's tooltip says when the block was made and last edited
// (the design of 2026-10-08: a line of the form Created <date> · Edited
// <date>, <time>), after the tooltip layer's 600 ms rest, from the times every
// block keeps across launches (docs/plans/row-ids-and-times.md).

import { expect, test } from '@playwright/test'
import { gotoSection, launchOn } from './workspace.js'

// The app's clock starts on a day of the fixture's year, so its dates read without one (docs/plans/app-clock.md).
const NOW = '2026-10-10T10:00:00'
const launch = launchOn(NOW)

const MADE = '[2026-10-03 Sat 09:15]'
const EDITED = '[2026-10-08 Thu 14:03]'
const PLAN = 'bt000000-0000-4000-a000-000000000001'
const FRESH = 'bt000000-0000-4000-a000-000000000002'

const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${MADE}
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: ${MADE}
:END:
*** Plan the trip
:PROPERTIES:
:ID: ${PLAN}
:CREATED: ${MADE}
:UPDATED: ${EDITED}
:END:
*** Fresh idea
:PROPERTIES:
:ID: ${FRESH}
:CREATED: ${EDITED}
:UPDATED: ${EDITED}
:END:
`

test('the bullet names the block\'s making and its last edit after the pointer rests on it', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const bullet = (id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"] .outline-item-toggle`).first()
    await expect(bullet(PLAN)).toHaveAttribute('title', 'Created 3 Oct 2026 · Edited 8 Oct, 14:03')
    await expect(bullet(FRESH)).toHaveAttribute('title', 'Created 8 Oct 2026, 14:03')

    // The app's own tooltip draws it once the pointer has rested.
    await bullet(PLAN).hover()
    await expect(page.locator('.app-tooltip')).toHaveText('Created 3 Oct 2026 · Edited 8 Oct, 14:03', { timeout: 3000 })
  } finally {
    await ws.close()
  }
})
