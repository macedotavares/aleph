// A search node's done counter counts its results, in the notebook and on
// its own page alike (backlog #1404), and a result ticked on the page counts
// while the page holds it, as the page's rows do.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const id = (n: number) => `sc000000-0000-4000-a000-00000000000${String(n)}`
const OPEN_TASKS = `{"filter":{"kind":"task","state":"todo"}}`
// Three open tasks for its results; under it, two rows of its own, both done.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO Call the plumber
${drawer(id(1))}*** TODO Water the plants
${drawer(id(2))}*** TODO Return the drill
${drawer(id(3))}*** Open tasks
${drawer(id(4), `:KIND: search\n:QUERY: ${OPEN_TASKS}\n`)}**** DONE A row of its own
${drawer(id(5))}**** DONE Another of its own
${drawer(id(6))}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`

test("a search node's counter reads its results in its row and in its page's title, a result ticked there among them", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = rowWithText(page, 'Open tasks')
    await expect(row.locator('.block-title-cell').first()).toHaveAttribute('data-task-count', '0/3')

    await row.locator('.outline-item-bullet').first().dblclick()
    const title = page.locator('.hoist-title')
    await expect(title).toHaveText('Open tasks')
    await expect(title).toHaveAttribute('data-task-count', '0/3')

    // Ticked on the page, the result stops matching and stays under the hand: the title counts it done.
    const box = rowWithText(page, 'Water the plants').locator(':scope > .task-checkbox')
    await box.click()
    await expect(box).toHaveAttribute('aria-checked', 'true')
    await expect(title).toHaveAttribute('data-task-count', '1/3')
  } finally {
    await ws.close()
  }
})
