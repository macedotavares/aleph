// The Library is a node's home; clones look like clones
// (docs/plans/library-home-clones.md).
//
// Found 2026-09-27: a tagged node written in Home drew as a clone pill, the
// same as its @-mention on a day, yet Tab under the one in Home added a child
// to the node and Tab under the one on the day made a local wrapper. Now the
// Library entry is the node's home. With one place outside it, that place is
// the node too, whatever made it; with two or more, every one of them is a
// clone, in look and in behaviour, a link-only row with notes under it
// included (docs/plans/exact-clones.md). The Library entry stays out of
// counts.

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
${drawer(ALICE)}*** Leads Weekly
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const org = (ws: Workspace) => workspaceText(ws.dir)
const section = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to))

/** A Home row by its text, as an editor or as a pill. */
function homeRow(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key][data-parent-block-id="00000000-0000-0000-0000-000000000008"]', {
      has: page.locator('.block-editor-input, .pill-widget', { hasText: new RegExp(`^${title}​?$`) }),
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
    const el = document.activeElement as HTMLElement
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const texts: Text[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text)
    const node = atEnd ? texts[texts.length - 1] : texts[0]
    const range = document.createRange()
    if (node) range.setStart(node, atEnd ? node.length : 0)
    else range.selectNodeContents(el)
    range.collapse(true)
    const sel = window.getSelection()!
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
  await childRowOf(page, 'Leads Weekly')
  await page.keyboard.type('@Alic', { delay: 40 })
  // Until the results arrive, the one entry is "+ Create "Alic"".
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Alice')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  // Leaving the row makes the lone mention a clone.
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1000)
}

test("a tagged node written in Home draws as the node, and a child typed under it goes into the node", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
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
    expect(withoutPropertyDrawers(section(text, '** Home', '** Library'))).toContain(`*** Milk\n*** [[id:${ALICE}][Alice]]\n*** Leads Weekly\n`)

    // The link line keeps her row in Home the node's own after a reload.
    const next = await ws.reopen()
    await gotoSection(next, 'Home')
    await expect(homeRow(next, 'Alice').locator('.block-editor-input')).toHaveText(/^Alice/)
    await expect(diamond(homeRow(next, 'Alice'))).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A wrapper with children is no place of the node
// (docs/plans/clones-pills-links.md, decision 2): once a child is typed under
// the mention, the row it wraps draws as a plain row holding a link, and
// Alice's row in Home is her one place again, so it is the node.
test('in two places outside the Library, both are clones, and stay so when the mention takes rows of its own', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await mentionAliceUnderLeads(page)

    const leads = page.locator('.outline-item', { has: homeRow(page, 'Leads Weekly') }).first()
    const mention = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.clone-pill') }).first()
    await expect(mention.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(mention)).toHaveCount(1)
    // The row where she was written looks the same now, and counts the other.
    const alice = homeRow(page, 'Alice')
    await expect(alice.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(alice)).toHaveCount(1)
    await expect(alice.locator('.block-reference-count')).toHaveCount(1)

    // The empty row below the mention: Tab, and what she says. The mention
    // becomes a link-only row with a row under it, still one of her places,
    // still drawn as her clone (docs/plans/exact-clones.md).
    await page.keyboard.press('Tab')
    await page.waitForTimeout(600)
    await page.keyboard.type('what she said', { delay: 20 })
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)
    await expect(leads.locator('.clone-pill', { hasText: /^Alice/ })).toHaveCount(1)
    await expect(diamond(leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.clone-pill') }).first())).toHaveCount(1)
    await expect(alice.locator('.clone-pill')).toHaveText(/Alice/)
    await expect(diamond(alice)).toHaveCount(1)

    const text = org(ws)
    const library = section(text, '** Library', '** Tags')
    expect(library).toContain(`*** Alice  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
    expect(library).not.toContain('what she said')
    expect(section(text, '*** Leads Weekly', '** Library')).toContain('what she said')
  } finally {
    await ws.close()
  }
})

// A link-only row with notes under it, the label typed short (Aaron's
// "aaron" under Sync RFP QUIPU, 2026-11-19): with the node shown in another
// row too, it reads the node's name and edits it; with the other row gone,
// it is a row holding the link again.
test('a link-only row with notes reads its node’s name while the node shows elsewhere, and edits it', async () => {
  const MEETING = 'lh000000-0000-4000-a000-000000000031'
  const source = SOURCE.replace(
    '*** Leads Weekly\n',
    `*** Leads Weekly\n${drawer(MEETING)}**** [[id:${ALICE}][ali]]\n${drawer('lh000000-0000-4000-a000-000000000032')}***** what she said\n`,
  )
  const ws = await launchWith(source)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const leads = page.locator('.outline-item', { has: homeRow(page, 'Leads Weekly') }).first()
    const row = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.clone-pill', { hasText: /^Alice/ }) }).first()
    // Rows that came with rows under them open folded.
    await page.waitForTimeout(600)
    if (!(await row.isVisible())) await homeRow(page, 'Leads Weekly').locator('.outline-item-bullet').first().click()
    await expect(row).toHaveCount(1)
    await expect(diamond(row)).toHaveCount(1)
    if (!(await leads.getByText('what she said').isVisible())) await row.locator('.outline-item-bullet').first().click()
    await expect(leads.getByText('what she said')).toBeVisible()
    const alice = homeRow(page, 'Alice')
    await expect(diamond(alice)).toHaveCount(1)

    // A double-click edits her name, everywhere.
    await row.locator('.clone-pill').dblclick()
    await caretTo(page, 'end')
    await page.keyboard.type(' Smith', { delay: 30 })
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)
    await expect(homeRow(page, 'Alice Smith').locator('.clone-pill')).toHaveText(/Alice Smith/)
    await expect(leads.locator('.clone-pill', { hasText: /^Alice Smith/ })).toHaveCount(1)
    await expect(leads.getByText('what she said')).toBeVisible()
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).toContain(`*** Alice Smith  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
    expect(section(text, '*** Leads Weekly', '** Library')).toContain(`[[id:${ALICE}][ali]]`)

    // Her row in Home deleted, the meeting's row is her one row: a row
    // holding its link, round, at once.
    await homeRow(page, 'Alice Smith').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    await page.waitForTimeout(800)
    await expect(leads.locator('.clone-pill')).toHaveCount(0)
    const plain = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input .inline-link', { hasText: /^ali$/ }) })
    await expect(plain).toHaveCount(1)
    await expect(diamond(plain)).toHaveCount(0)
    await expect(leads.getByText('what she said')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a node made by a lone @-mention is the node, round, and leaves the Library while it has no tag', async () => {
  // Since 2026-11-19 (docs/plans/exact-clones.md): its only row is the node,
  // whatever made it, and the file writes it there.
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await childRowOf(page, 'Leads Weekly')
    await page.keyboard.type('@Zeferino', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Create')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)

    const leads = page.locator('.outline-item', { has: homeRow(page, 'Leads Weekly') }).first()
    const made = leads.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Zeferino/ }) })
    await expect(made).toHaveCount(1)
    await expect(diamond(made)).toHaveCount(0)
    await expect(leads.locator('.clone-pill', { hasText: /Zeferino/ })).toHaveCount(0)
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).not.toContain('Zeferino')
    expect(section(text, '*** Leads Weekly', '** Library')).toMatch(/^\*\*\*\* Zeferino$/m)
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
    await gotoSection(page, 'Home')
    await childRowOf(page, 'Leads Weekly')
    await page.keyboard.type('@Zeferino', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Create')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.type('#pers', { delay: 60 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('person')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(600)

    // The caret is still in the row, which shows the tag it put on Zeferino.
    const row = page.locator('.outline-item-row[data-row-key]', { hasText: 'Zeferino' }).last()
    await expect(row.locator('.block-tag-name')).toHaveText(['person'])
    await expect(row.locator('.inline-link, .clone-pill')).toHaveText(/Zeferino/)
    await page.locator('.section-title').click()
    await page.waitForTimeout(1500)
    const text = org(ws)
    expect(section(text, '** Library', '** Tags')).toMatch(/^\*\*\* Zeferino  :person:\n:PROPERTIES:/m)
    expect(section(text, '*** Leads Weekly', '** Library')).toMatch(/^\*\*\*\* \[\[ref:[0-9a-f-]+\]\[Zeferino\]\]$/m)
  } finally {
    await ws.close()
  }
})

test("merging keys don't swallow the node's own row", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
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
    await page.waitForTimeout(1500)
    expect(org(ws)).toContain(`*** Alice  :person:\n:PROPERTIES:\n:ID: ${ALICE}\n`)
  } finally {
    await ws.close()
  }
})

test('References lists the meeting, and no Library entry', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await mentionAliceUnderLeads(page)
    await page.locator('.section-title').click()
    await page.waitForTimeout(600)

    await homeRow(page, 'Alice').locator('.outline-item-bullet').first().dblclick()
    await page.waitForTimeout(800)
    const clonedIn = page
      .locator('.references-section .references-subsection')
      .filter({ hasText: 'Cloned in' })
      .first()
    await expect(clonedIn).toContainText('Leads Weekly')
    await expect(clonedIn).not.toContainText('Library')
  } finally {
    await ws.close()
  }
})
