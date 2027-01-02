// A pinned day reads as every day does, "Friday, 25 September": a pin is
// never a node's home, so its path runs through its month (filed 2026-09-28).

import { expect, test } from '@playwright/test'
import { launchOn } from './workspace.js'
import { heading } from '../test-support/org-headings.js'

// The app's clock starts on a day of the fixture's year, so its dates read without one (docs/plans/app-clock.md).
const NOW = '2026-09-20T10:00:00'
const launch = launchOn(NOW)

const DAY = 'fe100000-0000-4000-a000-000000000003'

// Favorites before Calendar in the file: its placement is the first a load
// makes, which is how the old rule picked it.
const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(2, 'Favorites', '00000000-0000-0000-0000-000000000006') +
  `*** [[id:${DAY}][25]]\n` +
  heading(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  heading(3, '2026', 'fe100000-0000-4000-a000-000000000001') +
  heading(4, '2026-09 September', 'fe100000-0000-4000-a000-000000000002') +
  heading(5, '2026-09-25 Friday', DAY) +
  heading(6, 'Something happened', 'fe100000-0000-4000-a000-000000000004')

test('a pinned day reads with its weekday and month in the sidebar', async () => {
  const ws = await launch(SOURCE)
  const { page } = ws
  try {
    await expect(page.locator('.sidebar-row-name').first()).toHaveText('Friday, 25 September')
  } finally {
    await ws.close()
  }
})
