// A pinned day reads as every day does, "Friday, 25 September": a pin is
// never a node's home, so its path runs through its month (filed 2026-09-28).

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const DAY = 'fe100000-0000-4000-a000-000000000003'

// Favorites before Calendar in the file: its placement is the first a load
// makes, which is how the old rule picked it.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(2, 'Favorites', '00000000-0000-0000-0000-000000000006') +
  `*** [[id:${DAY}][25]]\n` +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  h(3, '2026', 'fe100000-0000-4000-a000-000000000001') +
  h(4, '2026-09 September', 'fe100000-0000-4000-a000-000000000002') +
  h(5, '2026-09-25 Friday', DAY) +
  h(6, 'Something happened', 'fe100000-0000-4000-a000-000000000004')

test('a pinned day reads with its weekday and month in the sidebar', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await expect(page.locator('.sidebar-pinned-title').first()).toHaveText('Friday, 25 September')
  } finally {
    await ws.close()
  }
})
