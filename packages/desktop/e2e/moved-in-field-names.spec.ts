// A file moved in from another workspace keeps its fields' names (backlog #2368): the row's Properties outline links a
// property only the other workspace defines, labelled Shelf, and this workspace's own properties file defines a Shelf.
// The load takes the field as this workspace's Shelf, and the next write names that property in the file.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceFiles, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const TEAPOT = 'mv000000-0000-4000-a000-000000000001'
const SHELF_THERE = 'mv000000-0000-4000-a000-000000000002'
const SHELF_HERE = 'mv000000-0000-4000-a000-000000000003'

// Two files: home.org, moved in, holds the row; properties.org defines this workspace's Shelf.
const WORKSPACE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Teapot
${drawer(TEAPOT)}**** Properties
:PROPERTIES:
:KIND: properties
:END:
***** [[id:${SHELF_THERE}][Shelf]]
****** Oak
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** Shelf
${drawer(SHELF_HERE, ':TYPE: free\n:MULTI: false\n')}`

test('a field another workspace defined loads as the property of its name here, and the file keeps the name', async () => {
  const ws = await launchWith(WORKSPACE)
  try {
    expect([...workspaceFiles(ws.dir).keys()]).toEqual(expect.arrayContaining(['home.org', 'properties.org']))
    await gotoSection(ws.page, 'Notebook')
    await rowWithText(ws.page, 'Teapot').locator('.outline-item-bullet').first().click()
    // The name cell: this workspace's Shelf, as its definition's pill; a field keyed by the other's id would read `prop@`.
    await expect(ws.page.locator('.property-table-key')).toHaveText([/^[\s\u200b]*Shelf[\s\u200b]*$/])
    await expect(ws.page.locator('.property-table-values .block-editor-input', { hasText: /^Oak$/ })).toBeVisible()

    // An edit of the row's text writes its file.
    await gotoSection(ws.page, 'Notebook')
    await rowWithText(ws.page, 'Teapot').locator('.block-editor-input').first().click()
    await ws.page.keyboard.press('ControlOrMeta+ArrowRight')
    await ws.page.keyboard.type(' set')
    await expect.poll(() => workspaceText(ws.dir)).toContain('* Teapot set\n')
    const text = workspaceText(ws.dir)
    expect(text).toMatch(new RegExp(`\\[\\[id:${SHELF_HERE}\\]\\[Shelf\\]\\]\\n\\*+ Oak`))
    expect(text).not.toContain('prop@')
    expect(text).not.toContain(SHELF_THERE)
  } finally {
    await ws.close()
  }
})
