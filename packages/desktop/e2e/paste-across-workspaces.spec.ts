// Rows copied in one workspace and pasted into another keep their properties'
// names (backlog #2201): the clipboard links each property's definition, the
// second workspace holds none of that id, and the paste takes it by the name.
// Two apps at once, each on its own folder, the system clipboard between them.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const TEAPOT = 'aw000000-0000-4000-a000-000000000001'
const SHELF_THERE = 'aw000000-0000-4000-a000-000000000002'
const PLANS = 'aw000000-0000-4000-a000-000000000003'
const SHELF_HERE = 'aw000000-0000-4000-a000-000000000004'

/** A workspace whose Home holds `rows` and whose Properties hold `definitions`. */
const workspace = (rows: string, definitions: string) => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${rows}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}${definitions}`

const shelf = (id: string) => `*** Shelf
${drawer(id, ':TYPE: free\n:MULTI: false\n')}`

const COPIED_FROM = workspace(
  `*** Teapot
${drawer(TEAPOT)}**** Properties
:PROPERTIES:
:KIND: properties
:END:
***** [[id:${SHELF_THERE}][Shelf]]
****** Oak
`,
  shelf(SHELF_THERE),
)

const plans = `*** Plans
${drawer(PLANS)}`

/** Copies Teapot in a workspace of its own, pastes it after Plans in one holding `definitions`, and hands that one over. */
async function pasteAcross(definitions: string, check: (to: Workspace) => Promise<void>): Promise<void> {
  const from = await launchWith(COPIED_FROM)
  try {
    const to = await launchWith(workspace(plans, definitions))
    try {
      await gotoSection(from.page, 'Notebook')
      await from.app.evaluate(({ clipboard }) => {
        clipboard.clear()
      })
      await rowWithText(from.page, 'Teapot')
        .locator('.block-editor-input')
        .first()
        .click({ modifiers: ['ControlOrMeta'] })
      await expect(rowWithText(from.page, 'Teapot')).toHaveClass(/is-selected/)
      await from.page.keyboard.press('ControlOrMeta+c')
      await expect.poll(() => from.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('* Teapot\n')

      await gotoSection(to.page, 'Notebook')
      await rowWithText(to.page, 'Plans').locator('.block-editor-input').first().click()
      await to.page.keyboard.press('ControlOrMeta+ArrowRight')
      await to.page.keyboard.press('ControlOrMeta+v')
      await expect(rowWithText(to.page, 'Teapot')).toBeVisible()
      await check(to)
    } finally {
      await to.close()
    }
  } finally {
    await from.close()
  }
}

/** The pasted row, opened, shows one field: Shelf, with Oak in it. */
async function expectShelfOak(to: Workspace): Promise<void> {
  await rowWithText(to.page, 'Teapot').locator('.outline-item-bullet').first().click()
  // The name cell: a property's name is its definition's pill there, a field of the row's own a plain word.
  await expect(to.page.locator('.property-table-key')).toHaveText([/^[\s\u200b]*Shelf[\s\u200b]*$/])
  await expect(to.page.locator('.property-table-values .block-editor-input', { hasText: /^Oak$/ })).toBeVisible()
}

test('a pasted row takes the property of the same name in the other workspace', async () => {
  await pasteAcross(shelf(SHELF_HERE), async (to) => {
    await expectShelfOak(to)
    await expect.poll(() => workspaceText(to.dir)).toMatch(new RegExp(`\\[\\[id:${SHELF_HERE}\\]\\[Shelf\\]\\]\\n\\*+ Oak`))
    expect(workspaceText(to.dir)).not.toContain('prop@')
    expect(workspaceText(to.dir)).not.toContain(SHELF_THERE)
  })
})

test('a pasted row keeps a field of its own under the name where the workspace has no such property', async () => {
  await pasteAcross('', async (to) => {
    await expectShelfOak(to)
    await expect.poll(() => workspaceText(to.dir)).toMatch(/\*+ Shelf\n\*+ Oak/)
    expect(workspaceText(to.dir)).not.toContain('prop@')
    expect(workspaceText(to.dir)).not.toContain(SHELF_THERE)
  })
})
