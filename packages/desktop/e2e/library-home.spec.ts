// The Library is a node's home; clones look like clones
// (docs/plans/library-home-clones.md).
//
// Found 2026-09-27: a tagged node written in Home drew as a clone pill, the
// same as its @-mention on a day, yet Tab under the one in Home added a child
// to the node and Tab under the one on the day made a local wrapper. Now the
// Library entry is the node's home. With one place outside it, that place is
// the node too, whatever made it; with two or more, a field that holds it
// among them, every one of its rows is a clone, in look and in behaviour
// (docs/plans/exact-clones.md, revised 2026-11-19). The Library entry stays
// out of counts.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const ALICE = 'lh000000-0000-4000-a000-000000000001'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

// Alice is tagged, so the Library files her on load.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Groceries
*** Milk
*** Alice  :person:
${drawer(ALICE)}*** Sales Weekly
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const org = (ws: Workspace) => workspaceText(ws.dir)
const section = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to))

/** A Home row by its text, as an editor or as a pill. */
function homeRow(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key][data-parent-block-id="00000000-0000-0000-0000-000000000008"]', {
      has: page.locator('.block-editor-input, .pill-widget', { hasText: new RegExp(`^${title}\u200b?$`) }),
    })
    .first()
}

/**
 * Put the caret at one end of the focused editor's text, inside its text node
 * as a typed caret sits.
 */
async function caretTo(page: Page, end: 'start' | 'end') {
  await page.waitForTimeout(200)
  await page.evaluate((atEnd) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const texts: Text[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text)
    const node = atEnd ? texts[texts.length - 1] : texts[0]
    const range = document.createRange()
    if (node) range.setStart(node, atEnd ? node.length : 0)
    else range.selectNodeContents(el)
    range.collapse(true)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }, end === 'end')
}

/** Enter at the end of a row's text, then Tab: a first child row. */
async function childRowOf(page: Page, title: string) {
  await homeRow(page, title).locator('.block-editor-input').click()
  await caretTo(page, 'end')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
}

/** The row's bullet draws a diamond, the clone mark. */
const diamond = (row: ReturnType<Page['locator']>) => row.locator('.outline-item-bullet[data-glyph="diamond"]')

async function mentionAliceUnderLeads(page: Page) {
  await childRowOf(page, 'Sales Weekly')
  await page.keyboard.type('@Alic', { delay: 40 })
  // Until the results arrive, the one entry is "+ Create "Alic"".
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Alice')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  // Leaving the row makes the lone mention a clone.
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1000)
}

test("a tagged node written in the Notebook draws as the node, and a child typed under it goes into the node", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const alice = homeRow(page, 'Alice')
    await expect(alice.locator('.block-editor-input')).toHaveText(/^Alice/)
    await expect(alice.locator('.clone-pill')).toHaveCount(0)
    await expect(diamond(alice)).toHaveCount(0)
    // Her Library entry is not a place anyone put her.
    await expect(alice.locator('.block-reference-count')).toHaveCount(0)

    await childRowOf(page, 'Alice')
    await page.keyboard.type('her own child', { delay: 20 })
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)

    // Written in full in the Library, with the child; a link line in Home.
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).toContain(`*** Alice  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
    expect(withoutPropertyDrawers(section(text, '** Library', '** Tags'))).toContain('*** Alice  :person:\n**** her own child\n')
    expect(withoutPropertyDrawers(section(text, '** Home', '** Library'))).toContain(`*** Milk\n*** [[id:${ALICE}][Alice]]\n*** Sales Weekly\n`)

    // The link line keeps her row in Home the node's own after a reload.
    const next = await ws.reopen()
    await gotoSection(next, 'Notebook')
    await expect(homeRow(next, 'Alice').locator('.block-editor-input')).toHaveText(/^Alice/)
    await expect(diamond(homeRow(next, 'Alice'))).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A wrapper with children is no place of the node
// (docs/plans/clones-pills-links.md, decision 2, restored 2026-11-19): once a child is typed under
// the mention, the row it wraps draws as a plain row holding a link, and
// Alice's row in Home is her one place again, so it is the node.
test('in two places outside the Library, both are clones; a child typed under one makes the other the node again', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await mentionAliceUnderLeads(page)

    const leads = page.locator('.outline-item', { has: homeRow(page, 'Sales Weekly') }).first()
    const mention = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.clone-pill') }).first()
    await expect(mention.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(mention)).toHaveCount(1)
    // The row where she was written looks the same now, and counts the other.
    const alice = homeRow(page, 'Alice')
    await expect(alice.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(alice)).toHaveCount(1)
    await expect(alice.locator('.block-reference-count')).toHaveCount(1)

    // The empty row below the mention: Tab, and what she says. The mention
    // becomes a wrapper with a child: a plain row holding the link.
    await page.keyboard.press('Tab')
    await page.waitForTimeout(600)
    await page.keyboard.type('what she said', { delay: 20 })
    await expect(leads.locator('.clone-pill')).toHaveCount(0)
    await expect(diamond(leads)).toHaveCount(0)
    // Her row in Home is the node again, at once.
    await expect(alice.locator('.clone-pill')).toHaveCount(0)
    await expect(diamond(alice)).toHaveCount(0)
    await expect(alice.locator('.block-editor-input')).toHaveText(/^Alice/)

    // A child typed under her row in Home goes into the node.
    await childRowOf(page, 'Alice')
    await page.keyboard.type('a note in Home', { delay: 20 })
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)

    const text = org(ws)
    const library = section(text, '** Library', '** Tags')
    expect(library).toContain(`*** Alice  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
    expect(library).not.toContain('what she said')
    expect(library).toContain('a note in Home')
    expect(section(text, '*** Sales Weekly', '** Library')).toContain('what she said')
  } finally {
    await ws.close()
  }
})

test('a node made by a lone @-mention is a link to it, and lives in the Library', async () => {
  // The words of 2026-11-19, evening (docs/plans/exact-clones.md, decision 9):
  // a mention of a node in no other place is a link, and stays one: a row of
  // its own whose text is the link, a click on it opening the node, the node
  // in the Library.
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await childRowOf(page, 'Sales Weekly')
    await page.keyboard.type('@Gaspar', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Create')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)

    const leads = page.locator('.outline-item', { has: homeRow(page, 'Sales Weekly') }).first()
    const made = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input .inline-link', { hasText: /^Gaspar$/ }) })
    await expect(made).toHaveCount(1)
    await expect(diamond(made)).toHaveCount(0)
    await expect(made.locator('.is-virtual-pill, .clone-pill')).toHaveCount(0)
    await expect(made).not.toHaveClass(/is-virtual-pill/)
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).toMatch(/^\*\*\* Gaspar\n:PROPERTIES:/m)
    expect(section(text, '*** Sales Weekly', '** Library')).toMatch(/^\*\*\*\* \[\[id:[0-9a-f-]+\]\[Gaspar\]\]\n:PROPERTIES:/m)

    // A click on the link opens Gaspar.
    await made.locator('.inline-link').click()
    await expect(page.locator('.hoist-title').last()).toHaveText('Gaspar')
  } finally {
    await ws.close()
  }
})

// A field that holds a node is one of its places, as a row is (the answer of
// 2026-11-19, docs/plans/exact-clones.md, revised): Alice, one row in Home and
// Bob's \`knows\`, is a clone on her row. A row nested under it by Tab turns
// it into a row of its own that mentions her, round, holding that row alone;
// her own rows stay on her page.
test('a node a field holds is a clone on its one row, and Tab under it makes a round link', async () => {
  const BOB = 'lh000000-0000-4000-a000-000000000041'
  const KNOWS = 'lh000000-0000-4000-a000-000000000042'
  const source = SOURCE.replace(
    `${drawer(ALICE)}*** Sales Weekly\n`,
    `${drawer(ALICE)}**** her own child\n*** Sales Weekly\n*** Bob\n:PROPERTIES:\n:ID: ${BOB}\n:CREATED: ${STAMP}\n:knows: [[id:${ALICE}][Alice]]\n:END:\n`,
  ) + `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** knows\n:PROPERTIES:\n:ID: ${KNOWS}\n:CREATED: ${STAMP}\n:TYPE: free\n:MULTI: t\n:VALUES: nodes\n:END:\n`
  const ws = await launchWith(source)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const alice = homeRow(page, 'Alice')
    await expect(alice.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(alice)).toHaveCount(1)

    // An empty row right under hers (Enter at the start of the row after it
    // makes one above it, the caret in it), a row typed there, Tab.
    await homeRow(page, 'Sales Weekly').locator('.block-editor-input').click()
    await caretTo(page, 'start')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.type('a row nested by Tab', { delay: 20 })
    await page.keyboard.press('Tab')
    await page.waitForTimeout(800)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)

    // Her row is a round row holding the link, with the new row alone under it.
    const link = page.locator('.outline-item-row[data-row-key][data-parent-block-id="00000000-0000-0000-0000-000000000008"]', {
      has: page.locator('.block-editor-input .inline-link', { hasText: /^Alice$/ }),
    })
    await expect(link).toHaveCount(1)
    await expect(diamond(link)).toHaveCount(0)
    await expect(page.locator('.clone-pill', { hasText: /^Alice/ })).toHaveCount(0)
    await expect(page.getByText('a row nested by Tab')).toBeVisible()
    await expect(page.getByText('her own child')).toHaveCount(0)
    const text = org(ws)
    expect(withoutPropertyDrawers(section(text, '** Library', '** Tags'))).toContain('*** Alice  :person:\n**** her own child\n')
    expect(withoutPropertyDrawers(section(text, '** Home', '** Library'))).toContain(`*** [[id:${ALICE}][Alice]]\n**** a row nested by Tab\n`)
  } finally {
    await ws.close()
  }
})

test('a node just made by a lone @-mention takes a # tag at once', async () => {
  // Found 2026-09-27: the `#` vanished until the row was left and focused
  // again, and the rest of the query stayed as text.
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await childRowOf(page, 'Sales Weekly')
    await page.keyboard.type('@Gaspar', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Create')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.type('#pers', { delay: 60 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('person')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(600)

    // The caret is still in the row, which shows the tag it put on Gaspar.
    const row = page.locator('.outline-item-row[data-row-key]', { hasText: 'Gaspar' }).last()
    await expect(row.locator('.block-tag-name')).toHaveText(['person'])
    await expect(row.locator('.inline-link, .clone-pill')).toHaveText(/Gaspar/)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).toMatch(/^\*\*\* Gaspar {2}:person:\n:PROPERTIES:/m)
    // The row stays a link to it (exact-clones.md, decision 9).
    expect(section(text, '*** Sales Weekly', '** Library')).toMatch(/^\*\*\*\* \[\[id:[0-9a-f-]+\]\[Gaspar\]\]\n:PROPERTIES:/m)
  } finally {
    await ws.close()
  }
})

test("merging keys don't swallow the node's own row", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // A plain row merges: Backspace at the start of Milk joins it to Groceries.
    await homeRow(page, 'Milk').locator('.block-editor-input').click()
    await caretTo(page, 'start')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(600)
    await expect(homeRow(page, 'GroceriesMilk').locator('.block-editor-input')).toHaveText(/^GroceriesMilk\s*$/)
    // Backspace at the start of Alice's row.
    await homeRow(page, 'Alice').locator('.block-editor-input').click()
    await caretTo(page, 'start')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(600)
    // Delete at the end of the row above.
    await homeRow(page, 'GroceriesMilk').locator('.block-editor-input').click()
    await caretTo(page, 'end')
    await page.keyboard.press('Delete')
    await page.waitForTimeout(600)

    await expect(homeRow(page, 'GroceriesMilk').locator('.block-editor-input')).toHaveText(/^GroceriesMilk\s*$/)
    await expect(homeRow(page, 'Alice').locator('.block-editor-input')).toHaveText(/^Alice/)
    await page.locator('.section-title').click()
    await expect.poll(() => org(ws)).toContain(`*** Alice  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
  } finally {
    await ws.close()
  }
})

test('References lists the meeting, and no Library entry', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await mentionAliceUnderLeads(page)
    await page.locator('.section-title').click()
    await page.waitForTimeout(600)

    await homeRow(page, 'Alice').locator('.outline-item-bullet').first().dblclick()
    await page.waitForTimeout(800)
    const clonedIn = page
      .locator('.references-section .references-subsection')
      .filter({ hasText: 'Cloned in' })
      .first()
    await expect(clonedIn).toContainText('Sales Weekly')
    await expect(clonedIn).not.toContainText('Library')
  } finally {
    await ws.close()
  }
})
