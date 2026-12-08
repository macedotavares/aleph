// Tasks in search nodes (O8b, docs/plans/o8b-tasks-in-search.md).

import { expect, test } from '@playwright/test'
import { launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'
import { addClauseButton, openSearchNode, searchResults } from './search-panel.js'

const SEARCH = 'tq000000-0000-4000-a000-000000000001'

const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tasks
${drawer(SEARCH, ':KIND: search\n')}*** Project
**** TODO Draft the brief
**** DONE Book the room
**** Notes
*** TODO Water the plants
`

const org = (dir: string) => workspaceText(dir)

test('"Task is open" lists the open tasks, and a ticked one stays until the next click outside', async () => {
  const ws = await launchWith(LIST)
  const { page } = ws
  try {
    await openSearchNode(page, 'Notebook', 'Tasks')
    await addClauseButton(page, '+ Task').click()
    expect(await searchResults(page, 'Tasks')).toEqual(['Draft the brief', 'Water the plants'])
    await expect.poll(() => org(ws.dir)).toContain('{"kind":"task","state":"todo"}')

    const clause = page.locator('.search-clause-row').last().locator('.search-clause-op-select')
    await clause.selectOption({ label: 'is done' })
    expect(await searchResults(page, 'Tasks')).toEqual(['Book the room'])
    await clause.selectOption({ label: 'is not a task' })
    expect(await searchResults(page, 'Tasks')).toEqual(['Notes', 'Project'])
    await clause.selectOption({ label: 'is open' })
    expect(await searchResults(page, 'Tasks')).toEqual(['Draft the brief', 'Water the plants'])

    // Tick one from the list: it stays, struck through, while the user works
    // in the search node (docs/plans/live-search-results.md).
    const panelItem = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Tasks$/ }) }).first()
    const water = panelItem.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Water the plants$/ }) })
    await water.locator(':scope > .task-checkbox').click()
    await expect(water).toHaveClass(/is-task-done/)
    expect(await searchResults(page, 'Tasks')).toEqual(['Draft the brief', 'Water the plants'])
    // A click outside it lets the ticked one go, with no reload.
    await page.locator('.block-editor-input', { hasText: /^Project$/ }).first().click()
    expect(await searchResults(page, 'Tasks')).toEqual(['Draft the brief'])
  } finally {
    await ws.close()
  }
})

test('ticking writes when it was done, and "Done in the last 7 days" finds it', async () => {
  const ws = await launchWith(LIST)
  const { page } = ws
  try {
    await openSearchNode(page, 'Notebook', 'Tasks')
    const project = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Project$/ }) }).first()
    await project.locator('.outline-item-toggle').first().click()
    const draft = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Draft the brief$/ }) }).first()
    await draft.locator(':scope > .task-checkbox').click()
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\*\* DONE Draft the brief\nCLOSED: \[\d{4}-\d{2}-\d{2} \w{3} \d{2}:\d{2}\]\n/)

    await addClauseButton(page, '+ Date').click()
    await page.locator('.search-clause-row').last().locator('.search-clause-op-select').first().selectOption('done')
    // Book the room was done before dates were kept: it has none.
    expect(await searchResults(page, 'Tasks')).toEqual(['Draft the brief'])

    // Unticking takes the line away.
    await draft.locator(':scope > .task-checkbox').click()
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('**** TODO Draft the brief\n**** DONE Book the room\n')
  } finally {
    await ws.close()
  }
})
