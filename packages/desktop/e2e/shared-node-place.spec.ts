// Placing a node someone shared from the window (docs/plans/network-1-people.md, 1b.2). Ana shares "Trip plan" and Bea joins it
// by link, where it lands under Network alone, in no place of hers (docs/plans/network.md, rule 13). Every case starts there. Move to…, in a
// With me row's menu or in the node's title, a drag out of Network (into a page, into a folded row, onto a tab) and a paste of
// the node's link on an empty row each make one more place and leave the home alone, so Network keeps listing the node. The line
// over its row and under its title says "Not in your outline" until then, and one Undo takes the place away. A drag over
// Network's own list, a destination that holds the node already and a destination inside the node change nothing. Ana's files
// are as they were. A pin of the node draws its name muted and says the same words until then (#2295).
// Network's rows take no selection (no sweep, no Cmd+click, no Shift with an arrow), so no case here
// selects two of them. The Graph leaves the node out until she places it, and again once Undo takes the place away
// (step 1b.3). Every name is invented.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present, type GraphMembership, type SharedNodeDetails } from '@aleph/shared'
import { NOT_IN_OUTLINE, takenOutWords, titleLine as titleWords, withMeLine } from '../src/lib/network-words.js'
import { invokeIn } from '../test-support/in-app.js'
import { heading } from '../test-support/org-headings.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { graphScene, waitForGraph } from './graph.js'
import { colourDistance, mainColour, pixelsIn, type Rgb } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { buttonOf, dialogOf, give, group } from './network-support.js'
import {
  ANA,
  ANA_TREE,
  BEA_TREE,
  CAMPING,
  FERRY,
  GARDEN,
  MAIN,
  TRIP,
  askToJoin,
  closeShare,
  copied,
  notebookRoot,
  placeTrip,
  rowEditor,
  showTrip,
  tripRow,
  typeAt,
  withPair,
  type Pair,
} from './shared-node-support.js'
import { gotoSection, workspaceText } from './workspace.js'

const RECIPES = '7b000000-0000-4000-8000-000000000002'
const SOUPS = '7b000000-0000-4000-8000-000000000003'
const LEEK = '7b000000-0000-4000-8000-000000000004'

/** Bea's Notebook: "Garden jobs", and "Recipes to try" holding "Soups", which holds "Leek and potato". Rows with rows start folded. */
const PLACING_TREE = `${BEA_TREE}${heading(3, 'Recipes to try', RECIPES)}${heading(4, 'Soups', SOUPS)}${heading(5, 'Leek and potato', LEEK)}`

/**
 * Ana's Notebook with her "Camping list" placed inside "Trip plan" too. Its own heading comes first, so the path a
 * picker reads for it is the Notebook's.
 */
const CAMPING_HEADING = heading(3, 'Camping list', CAMPING)
const ANA_WITH_A_PLACE_INSIDE = `${ANA_TREE.replace(CAMPING_HEADING, '').replace(
  heading(3, 'Trip plan', TRIP),
  `${CAMPING_HEADING}${heading(3, 'Trip plan', TRIP)}`,
)}**** [[id:${CAMPING}][Camping list]]\n`

/** The line over the node's row in With me, and the one under its title, in the window's own words: Ana shares it with Bea. */
function line(notPlaced: boolean, words = withMeLine): string {
  const node: SharedNodeDetails = {
    node: TRIP,
    title: 'Trip plan',
    relay: '',
    online: true,
    apart: null,
    opened: true,
    owner: 'ana',
    role: 'edit',
    members: [{ person: 'ana', name: ANA, role: 'edit' }],
    you: 'bea',
    keyed: false,
    invitations: [],
    unsent: 0,
  }
  return words(node, notPlaced)
}

// The toasts of a placing, as `src/hooks/tab-drop.ts` words them. That file can't be imported here: it reaches the
// window's React contexts, which the specs' type check doesn't read.
const INSIDE_ITSELF = 'A node can’t go inside itself.'
const placedIn = (page: string): string => `Placed in ${page}`
const PLACED_IN_RECIPES = placedIn('Recipes to try')

// ---- Bea's window ------------------------------------------------------------

const withMe = (page: Page): Locator => group(page, 'With me')
const rowIn = (within: Locator, id: string): Locator => within.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
const listed = (page: Page, id = TRIP): Locator => rowIn(withMe(page), id)
/** The words over the node's row in With me. */
const about = (page: Page, id = TRIP): Locator =>
  withMe(page)
    .locator('.references-entry', { has: page.locator(`.references-entry-row > .outline-item > .outline-item-row[data-row-block-id="${id}"]`) })
    .locator('.references-entry-about-words')
const titleLine = (page: Page): Locator => page.locator(`${MAIN} .shared-page-line .network-about`)
const mainRow = (page: Page, id: string): Locator => page.locator(MAIN).locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
const side = (page: Page): Locator => page.locator('.app-main--side')
const toasts = (page: Page): Locator => page.locator('.toast')
const toast = (page: Page, words: string): Locator => page.locator('.toast', { hasText: words })
const menuItem = (page: Page, label: string): Locator => page.locator('.block-context-menu-item', { hasText: label })
const titlebarTab = (page: Page, title: string): Locator =>
  page.locator('.main-titlebar .titlebar-tab').filter({ has: page.locator('.titlebar-tab-title', { hasText: new RegExp(`^${title}$`) }) })

/** Bea's files, without their property drawers. Her `shared/` folder is not among them. */
const files = (pair: Pair): string => withoutPropertyDrawers(workspaceText(pair.wb.dir))
/** How many lines of Bea's files place or name the node `id`. */
const links = (pair: Pair, id = TRIP): number => files(pair).split(`[[id:${id}]`).length - 1
/** Whether Bea's folder holds the node's own file, which it does while her outline places it. */
const held = (pair: Pair, id = TRIP): boolean => existsSync(join(pair.wb.dir, 'shared', `${id}.org`))

/** "Recipes to try" in Bea's files with nothing placed in it, and with `after` following its own rows. */
const recipes = (after: string): RegExp => new RegExp(`\\*\\*\\* Recipes to try\\n\\*\\*\\*\\* Soups\\n\\*\\*\\*\\*\\* Leek and potato\\n${after}`)
const LINK = `\\[\\[id:${TRIP}\\]`

async function deleteByMenu(page: Page, on: Locator): Promise<void> {
  await on.click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Delete block', { exact: true }).click()
}

/** From the node's title, Bea takes her one place of it away, which `placeTrip` gave it in her "Garden jobs". */
async function takeOut(pair: Pair): Promise<void> {
  const { b } = pair
  await deleteByMenu(b, b.locator(`${MAIN} .hoist-title`))
  await expect.poll(() => links(pair)).toBe(0)
  await expect.poll(() => held(pair)).toBe(false)
}

/** Shows Network, where the node Bea joined stands alone: her files hold nothing of it. */
async function startUnplaced(pair: Pair): Promise<void> {
  expect(links(pair)).toBe(0)
  expect(held(pair)).toBe(false)
  await gotoSection(pair.b, 'Network')
  await expect(about(pair.b)).toHaveText(line(true))
}

/** Ana shares her "Camping list" too and Bea joins it, so that With me lists two nodes, neither placed. */
async function secondNode(pair: Pair): Promise<void> {
  const { a, b } = pair
  await rowEditor(a, CAMPING).click({ button: 'right' })
  await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(a).locator('.confirm-title')).toHaveText('Share Camping list')
  await a.evaluate(() => {
    delete document.documentElement.dataset['copied']
  })
  await buttonOf(a, 'Copy invitation link').click()
  await expect.poll(() => copied(a), { timeout: 15_000 }).toContain('aleph://join?')
  const link = await copied(a)
  await closeShare(a)
  await askToJoin(b, link, null)
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Camping list'], { timeout: 45_000 })
  expect(links(pair, CAMPING)).toBe(0)
  expect(held(pair, CAMPING)).toBe(false)
}

/** Move to… in the menu of `on`, with "Recipes to try" picked. */
async function moveToRecipes(page: Page, on: Locator): Promise<void> {
  await on.click({ button: 'right' })
  await menuItem(page, 'Move to…').click()
  await expect(page.locator('.picker-search')).toBeFocused()
  await page.keyboard.type('Recipes to')
  await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Recipes to try'])
  await page.keyboard.press('Enter')
  await expect(page.locator('.picker-popover')).toHaveCount(0)
}

/** "Recipes to try" open in the side pane, and Network in front of it. */
async function recipesAside(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await mainRow(page, RECIPES).locator('.block-editor-input').first().click({ button: 'right' })
  await menuItem(page, 'Open to the side').click()
  await expect(side(page).locator('.hoist-title')).toHaveText(['Recipes to try'])
  await gotoSection(page, 'Network')
  await expect(listed(page)).toBeVisible()
  await expect(rowIn(side(page), SOUPS)).toBeVisible()
}

const centre = async (el: Locator): Promise<{ x: number; y: number }> => {
  const box = present(await el.boundingBox())
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * Presses the With me row's bullet and carries it to `to`, the button still down. The pointer moves in several steps:
 * the first starts the drag, and the copy cursor arrives with the next.
 */
async function carry(page: Page, to: { x: number; y: number }, id = TRIP): Promise<void> {
  const from = await centre(listed(page, id).locator('.outline-item-bullet').first())
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + 8, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await expect(page.locator('.outliner-dnd-ghost')).toBeVisible()
}

/** Just under "Soups" in the side pane: as its sibling, or one step in, as a row of it. */
async function underSoups(page: Page, depth: 0 | 1): Promise<{ x: number; y: number }> {
  const row = rowIn(side(page), SOUPS)
  const box = present(await row.boundingBox())
  const bullet = await centre(row.locator('.outline-item-bullet').first())
  return { x: bullet.x + depth * 20, y: box.y + box.height - 3 }
}

/** Pastes `text` where the caret is, as Cmd+V does, without writing it to this computer's clipboard. */
async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
}

/** A new empty row after the row `id` of Bea's Notebook, the caret in it. */
async function newRowAfter(page: Page, id: string): Promise<void> {
  await rowEditor(page, id).click()
  await page.keyboard.press(lineEndKey)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent.replace(/\u200B/g, ''))).toBe('')
}

/** Whether Bea's Graph draws the node: `null` while the view has neither a scene nor its empty state. */
function graphDraws(page: Page): Promise<boolean | null> {
  return page.evaluate(async (id) => {
    const view = document.querySelector<HTMLElement & { __graph?: () => Promise<{ nodes: Array<{ id: string }> }> }>('.graph-view')
    if (view?.querySelector('.graph-empty-message')?.textContent.startsWith('No connections yet')) return false
    return view?.__graph ? (await view.__graph()).nodes.some((n) => n.id === id) : null
  }, TRIP)
}

interface AnaFiles {
  notes: string
  shared: string
  manifest: string
}

/** Ana's files as they stand, the shared node's own file and manifest among them. */
function anaFiles(pair: Pair): AnaFiles {
  const own = (path: string): string => readFileSync(join(pair.wa.dir, path), 'utf8')
  return { notes: workspaceText(pair.wa.dir), shared: own(`shared/${TRIP}.org`), manifest: own(`.aleph/shared/${TRIP}.json`) }
}

/** `files` without what Bea's writing in "Book the ferry" changes: its words, its time, and the mark of who wrote the file. */
function butForTheRow(files: AnaFiles): AnaFiles {
  const plain = (text: string): string => text.replace('Book the ferry soon', 'Book the ferry').replace(/^(:UPDATED:|# Written by Aleph:).*\n/gm, '')
  return { notes: plain(files.notes), shared: plain(files.shared), manifest: files.manifest }
}

/** Runs `body` on a pair whose Bea has the Notebook of `PLACING_TREE`. */
function placing(name: string, body: (pair: Pair) => Promise<void>, anaTree = ANA_TREE): void {
  test(name, async () => {
    test.setTimeout(300_000)
    await withPair(body, { beaTree: PLACING_TREE, anaTree })
  })
}

/** The name on the pin of `title` in the sidebar. */
const pinName = (page: Page, title: string): Locator =>
  page.locator('.sidebar-pin > .outline-item > .outline-item-row .sidebar-row-name', { hasText: new RegExp(`^${title}$`) })

async function pinByMenu(page: Page, on: Locator): Promise<void> {
  await on.click({ button: 'right' })
  await menuItem(page, 'Pin to sidebar').click()
}

/** The colour a name's strokes draw, read from its pixels as the one furthest from the ground under them, and that ground. */
async function inkOfName(page: Page, name: Locator): Promise<{ ink: Rgb; ground: Rgb }> {
  const box = present(await name.boundingBox())
  const ground = await mainColour(page, box)
  const pixels = await pixelsIn(page, box)
  let ink = ground
  for (let x = box.x; x < box.x + box.width; x += 0.5) {
    for (let y = box.y; y < box.y + box.height; y += 0.5) {
      const at = pixels.at(x, y)
      if (colourDistance(at, ground) > colourDistance(ink, ground)) ink = at
    }
  }
  return { ink, ground }
}

// ---- the cases ---------------------------------------------------------------

placing('a pin of the node draws its name muted and says it isn’t in her outline, until the node is placed', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await pinByMenu(b, listed(b).locator('.block-editor-input').first())
  await gotoSection(b, 'Notebook')
  await pinByMenu(b, rowEditor(b, GARDEN))
  await gotoSection(b, 'Network')

  const shared = pinName(b, 'Trip plan')
  const own = pinName(b, 'Garden jobs')
  await expect(shared).toHaveAttribute('title', NOT_IN_OUTLINE)
  await expect(shared).toHaveAccessibleDescription(NOT_IN_OUTLINE)
  await expect(shared).toHaveAttribute('data-unplaced', '')
  await expect(own).toHaveAttribute('title', 'Garden jobs')
  await expect(own).not.toHaveAttribute('data-unplaced')
  await expect(own).not.toHaveAttribute('aria-description')
  // The pin's row keeps the height of any other.
  expect(present(await shared.boundingBox()).height).toBe(present(await own.boundingBox()).height)
  // The words in the app's own tooltip, under the pointer.
  await shared.hover()
  await expect(b.locator('.app-tooltip')).toHaveText(NOT_IN_OUTLINE)

  // In both themes the muted name reads apart from a pin's own ink, nearer the sidebar's ground than it. The window's
  // material isn't in a screenshot, so the sidebar takes the colour the material stands for under its veil.
  await b.locator('.sidebar').evaluate((el) => {
    el.style.background = 'var(--sidebar-material)'
  })
  for (const theme of ['light', 'dark']) {
    await b.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t)
    }, theme)
    await b.mouse.move(700, 500)
    await expect(b.locator('.app-tooltip')).toHaveCount(0)
    await b.waitForTimeout(400)
    const muted = await inkOfName(b, shared)
    const plain = await inkOfName(b, own)
    expect(colourDistance(muted.ink, plain.ink)).toBeGreaterThan(0.04)
    expect(colourDistance(muted.ink, muted.ground)).toBeLessThan(colourDistance(plain.ink, plain.ground))
  }
  await b.evaluate(() => {
    document.documentElement.removeAttribute('data-theme')
  })

  // Placed, the pin looks like any other; taken out again by Undo, it says so again.
  await moveToRecipes(b, listed(b).locator('.block-editor-input').first())
  await expect(shared).not.toHaveAttribute('data-unplaced')
  await expect(shared).toHaveAttribute('title', 'Trip plan')
  await expect(shared).not.toHaveAttribute('aria-description')
  await expect.poll(async () => colourDistance((await inkOfName(b, shared)).ink, (await inkOfName(b, own)).ink)).toBeLessThan(0.02)
  await b.keyboard.press('ControlOrMeta+z')
  await expect(shared).toHaveAttribute('data-unplaced', '')
  await expect(shared).toHaveAttribute('title', NOT_IN_OUTLINE)
})

placing('the line in With me and under the title says the node isn’t in her outline, and stops once it is placed', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await listed(b).locator('.outline-item-bullet').first().dblclick()
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
  await expect(titleLine(b)).toHaveText(line(true, titleWords))

  // Placed from the title, and both lines follow.
  await moveToRecipes(b, b.locator(`${MAIN} .hoist-title`))
  await expect(titleLine(b)).toHaveText(line(false, titleWords))
  await gotoSection(b, 'Network')
  await expect(about(b)).toHaveText(line(false))
})

placing('Move to… in a With me row’s menu places the node, says where, keeps it in Network, and Undo takes it out again', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)

  await moveToRecipes(b, listed(b).locator('.block-editor-input').first())
  const said = toast(b, PLACED_IN_RECIPES)
  await expect(said).toBeVisible()
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(false))
  await expect.poll(() => held(pair)).toBe(true)
  await expect.poll(() => files(pair)).toMatch(recipes(`\\*\\*\\*\\* ${LINK}`))

  await said.getByRole('button', { name: 'Show' }).click()
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Recipes to try'])
  await expect(mainRow(b, TRIP)).toBeVisible()

  await b.keyboard.press('ControlOrMeta+z')
  await expect(mainRow(b, TRIP)).toHaveCount(0)
  await expect.poll(() => held(pair)).toBe(false)
  await expect.poll(() => links(pair)).toBe(0)
  await gotoSection(b, 'Network')
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(true))
})

placing('Move to… in the node’s title places it, and the path then leads to Recipes to try', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await listed(b).locator('.outline-item-bullet').first().dblclick()
  await expect(titleLine(b)).toHaveText(line(true, titleWords))
  const crumbs = b.locator(`${MAIN} .breadcrumb-bar .crumb`)
  await expect(crumbs.filter({ hasText: 'Recipes to try' })).toHaveCount(0)

  await moveToRecipes(b, b.locator(`${MAIN} .hoist-title`))
  await expect(toast(b, PLACED_IN_RECIPES)).toBeVisible()
  await expect(titleLine(b)).toHaveText(line(false, titleWords))
  await expect(crumbs.filter({ hasText: 'Recipes to try' })).toHaveCount(1)
  await expect.poll(() => files(pair)).toMatch(recipes(`\\*\\*\\*\\* ${LINK}`))
  // A place was made: the home is where it was, so Network still lists the node.
  await gotoSection(b, 'Network')
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(false))
})

placing('a drag to the page open to the side places the node where it was let go and says nothing; again, it says the page has it', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await recipesAside(b)

  await carry(b, await underSoups(b, 0))
  await expect(b.locator('.outliner-dnd-indicator')).toHaveCount(1)
  // The drag places a copy: the cursor says so, and the row it came from keeps its ink.
  await expect(b.locator('body')).toHaveClass(/outliner-dnd-copy/)
  await expect(b.locator('body')).toHaveCSS('cursor', 'copy')
  await expect(listed(b)).toHaveCSS('opacity', '1')
  await b.mouse.up()

  await expect(rowIn(side(b), TRIP)).toBeVisible()
  await expect.poll(() => files(pair)).toMatch(recipes(`\\*\\*\\*\\* ${LINK}`))
  await expect.poll(() => held(pair)).toBe(true)
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(false))
  await expect(toasts(b)).toHaveCount(0)

  // Let go on the same page again: it holds the node already.
  const before = files(pair)
  await carry(b, await underSoups(b, 0))
  await b.mouse.up()
  await expect(toast(b, 'Recipes to try already has that node.')).toBeVisible()
  await expect(rowIn(side(b), TRIP)).toHaveCount(1)
  expect(files(pair)).toBe(before)
})

placing('a drag onto the folded Soups places the node there and says so', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await recipesAside(b)
  await expect(rowIn(side(b), LEEK)).toHaveCount(0)

  await carry(b, await underSoups(b, 1))
  await b.mouse.up()

  await expect(toast(b, placedIn('Soups'))).toBeVisible()
  await expect(rowIn(side(b), LEEK)).toHaveCount(0)
  await expect.poll(() => files(pair)).toMatch(new RegExp(`\\*\\*\\*\\*\\* Leek and potato\\n\\*\\*\\*\\*\\* ${LINK}`))
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(false))
})

placing('a drag onto a tab places the node at the end of its page and says so, with Show', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await gotoSection(b, 'Notebook')
  await rowEditor(b, GARDEN).click({ button: 'right' })
  await menuItem(b, 'Open in new tab').click()
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Garden jobs'])
  await titlebarTab(b, 'Notebook').locator('.titlebar-tab-title').click()
  await gotoSection(b, 'Network')
  await expect(listed(b)).toBeVisible()

  await carry(b, await centre(titlebarTab(b, 'Garden jobs')))
  await expect(titlebarTab(b, 'Garden jobs')).toHaveAttribute('data-drop-over', '')
  await b.mouse.up()

  const said = toast(b, placedIn('Garden jobs'))
  await expect(said).toBeVisible()
  await expect.poll(() => files(pair)).toMatch(new RegExp(`\\*\\*\\* Garden jobs\\n\\*\\*\\*\\* ${LINK}`))
  await expect(listed(b)).toBeVisible()
  await expect(about(b)).toHaveText(line(false))
  await said.getByRole('button', { name: 'Show' }).click()
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Garden jobs'])
  await expect(mainRow(b, TRIP)).toBeVisible()
})

placing('a drag over Network’s own list shows no line and changes nothing', async (pair) => {
  const { b } = pair
  await secondNode(pair)
  await gotoSection(b, 'Network')
  await expect(about(b)).toHaveText(line(true))
  await expect(listed(b, CAMPING)).toBeVisible()
  const before = files(pair)

  // Just under the other node's row, level with its bullet: a place between the two rows of the list.
  const other = listed(b, CAMPING)
  const box = present(await other.boundingBox())
  const bullet = await centre(other.locator('.outline-item-bullet').first())
  await carry(b, { x: bullet.x, y: box.y + box.height - 3 })
  await expect(b.locator('.outliner-dnd-indicator')).toHaveCount(0)
  await b.mouse.up()

  await expect(b.locator('.outliner-dnd-ghost')).toHaveCount(0)
  await expect(toasts(b)).toHaveCount(0)
  await expect(about(b)).toHaveText(line(true))
  await expect(withMe(b).locator('.references-entry')).toHaveCount(2)
  expect(files(pair)).toBe(before)
  expect(held(pair)).toBe(false)
})

// The picker offers no node inside the one it moves by its path, so the way there is a node of the owner's that stands
// inside it and elsewhere: By me lists the node in Ana's window.
placing(
  'Move to… into a node that stands inside the node says it can’t go inside itself, and changes nothing',
  async (pair) => {
    const { a } = pair
    await gotoSection(a, 'Network')
    const mine = rowIn(group(a, 'By me'), TRIP)
    await expect(mine).toBeVisible()
    const before = anaFiles(pair)

    await mine.locator('.block-editor-input').first().click({ button: 'right' })
    await menuItem(a, 'Move to…').click()
    await expect(a.locator('.picker-search')).toBeFocused()
    await a.keyboard.type('Camping')
    await expect(a.locator('.picker-item .suggestion-row-title')).toHaveText(['Camping list'])
    await a.keyboard.press('Enter')

    await expect(toast(a, INSIDE_ITSELF)).toBeVisible()
    await expect(mine).toBeVisible()
    expect(anaFiles(pair)).toEqual(before)
  },
  ANA_WITH_A_PLACE_INSIDE,
)

placing('Delete of the node’s last place, Undo and Redo leave her outline, With me and her folder agreeing', async (pair) => {
  const { b } = pair
  const inGarden = b.locator(`${MAIN} .outline-item-row[data-parent-block-id="${GARDEN}"][data-row-block-id="${TRIP}"]`)
  const agrees = async (placed: boolean): Promise<void> => {
    await expect.poll(() => held(pair)).toBe(placed)
    await expect.poll(() => links(pair)).toBe(placed ? 1 : 0)
    await notebookRoot(b)
    // "Garden jobs" starts folded once it holds a row.
    if (placed && (await inGarden.count()) === 0) await mainRow(b, GARDEN).locator('.outline-item-toggle').first().click()
    await expect(inGarden).toHaveCount(placed ? 1 : 0, { timeout: 15_000 })
    await gotoSection(b, 'Network')
    await expect(listed(b)).toBeVisible()
    await expect(about(b)).toHaveText(line(!placed))
  }
  await placeTrip(pair)
  await takeOut(pair)
  await agrees(false)
  await b.keyboard.press('ControlOrMeta+z')
  await agrees(true)
  await b.keyboard.press('ControlOrMeta+Shift+z')
  await agrees(false)
})

placing('a press on a With me row puts the caret in its title, and leaves it read-only where she can only view', async (pair) => {
  const { a, b } = pair
  await startUnplaced(pair)
  const title = listed(b).locator('.block-editor-input').first()
  await title.click()
  await expect(title).toBeFocused()
  await expect(title).toHaveAttribute('contenteditable', 'true')
  await b.keyboard.press('Escape')

  await give(a, 'Can view')
  await expect(listed(b).locator('.shared-view-chip')).toHaveText('Can view', { timeout: 15_000 })
  await expect(about(b)).toHaveText(line(true))
  await expect(title).toHaveAttribute('contenteditable', 'false')
  await title.click()
  expect(await b.evaluate(() => document.activeElement?.closest('[contenteditable="true"]') ?? null)).toBeNull()
})

placing('the node’s link pasted alone on an empty row becomes the node in one step, and inside a sentence a link with its title', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await listed(b).locator('.block-editor-input').first().click({ button: 'right' })
  await menuItem(b, 'Copy link').click()
  const link = await copied(b)
  expect(link).toBe(`aleph://id/${TRIP}`)
  await gotoSection(b, 'Notebook')

  await newRowAfter(b, GARDEN)
  await paste(b, link)
  await expect(mainRow(b, TRIP)).toBeVisible()
  await expect.poll(() => files(pair)).toMatch(new RegExp(`\\*\\*\\* Garden jobs\\n\\*\\*\\* ${LINK}`))
  await expect.poll(() => held(pair)).toBe(true)

  // One Undo takes the place away and leaves the address as it was pasted.
  await b.keyboard.press('ControlOrMeta+z')
  await expect(mainRow(b, TRIP)).toHaveCount(0)
  await expect.poll(() => files(pair)).toMatch(new RegExp(`\\*\\*\\* Garden jobs\\n\\*\\*\\* ${link}\\n`))
  await expect.poll(() => held(pair)).toBe(false)

  const addressRow = b.locator(`${MAIN} .block-editor-input`, { hasText: link }).first()
  await addressRow.click()
  await b.keyboard.press(lineEndKey)
  await b.keyboard.press('Enter')
  await b.keyboard.type('see ')
  // The words reach the file first, as they do before a person's paste. A paste in the same instant as the typing,
  // right after an Undo, leaves the window's list a step behind for the harness's check.
  await expect.poll(() => files(pair)).toContain('*** see')
  await paste(b, link)
  await expect.poll(() => files(pair)).toContain(`*** see [[id:${TRIP}][Trip plan]]`)
  await expect(mainRow(b, TRIP)).toHaveCount(0)
  expect(held(pair)).toBe(false)
  await gotoSection(b, 'Network')
  await expect(about(b)).toHaveText(line(true))
})

placing('taking the node out of its last place says it stays in Network, and Show opens Network', async (pair) => {
  const { b } = pair
  await placeTrip(pair)
  await takeOut(pair)
  const said = toast(b, takenOutWords('Trip plan'))
  await expect(said).toBeVisible()
  await said.getByRole('button', { name: 'Show' }).click()
  await expect(b.locator('aside.sidebar .sidebar-item--active .sidebar-item-label')).toHaveText('Network')
  await expect(listed(b)).toBeVisible()
})

placing('Ana’s outline and files don’t change when Bea places the node', async (pair) => {
  const { a, b } = pair
  await startUnplaced(pair)
  await showTrip(a)
  const before = anaFiles(pair)

  await moveToRecipes(b, listed(b).locator('.block-editor-input').first())
  await expect.poll(() => held(pair)).toBe(true)

  // A row Bea writes after the place reaches Ana, so whatever the place sent has reached her by then.
  await listed(b).locator('.outline-item-toggle').first().click()
  await typeAt(b, FERRY, 'Book the ferry'.length, ' soon')
  await expect(rowEditor(a, FERRY)).toHaveText('Book the ferry soon', { timeout: 15_000 })
  await expect.poll(() => anaFiles(pair).shared).toContain('Book the ferry soon')
  expect(butForTheRow(anaFiles(pair))).toEqual(butForTheRow(before))
  await expect(tripRow(a)).toHaveCount(1)
})

placing('the Graph leaves Trip plan out until Bea places it, draws it with the line from her row once she does, and leaves it out after Undo', async (pair) => {
  const { b } = pair
  await startUnplaced(pair)
  await listed(b).locator('.block-editor-input').first().click({ button: 'right' })
  await menuItem(b, 'Copy link').click()
  const link = await copied(b)

  // A row of her own names the node in a sentence, which gives the Graph a line to draw and no place to the node.
  await gotoSection(b, 'Notebook')
  await newRowAfter(b, GARDEN)
  await b.keyboard.type('Ask Ana about ')
  await expect.poll(() => files(pair)).toContain('*** Ask Ana about')
  await paste(b, link)
  await expect.poll(() => files(pair)).toContain(`[[id:${TRIP}][Trip plan]]`)
  const nodeOf = async (): Promise<string | null> => (await invokeIn<GraphMembership>(b, 'get_graph_membership', { ids: [TRIP] })).nodeOf[TRIP] ?? null
  await expect.poll(nodeOf).toBeNull()

  await gotoSection(b, 'Network')
  await moveToRecipes(b, listed(b).locator('.block-editor-input').first())
  await expect.poll(nodeOf).toBe(TRIP)
  await gotoSection(b, 'Graph')
  await waitForGraph(b)
  expect((await graphScene(b)).edges.some((e) => e.target === TRIP)).toBe(true)

  await gotoSection(b, 'Notebook')
  await b.keyboard.press('ControlOrMeta+z')
  await expect.poll(nodeOf).toBeNull()
  await gotoSection(b, 'Graph')
  await expect.poll(() => graphDraws(b)).toBe(false)
})

test('a node of hers that Ana’s unplaced node also places shows a plain bullet and no Unwrap, and the clone mark while she places it', async () => {
  test.setTimeout(300_000)
  // Both hold a "Camping list" of one id, as two copies of a page do. Ana's stands inside "Trip plan" too.
  const beaTree = `${PLACING_TREE}${CAMPING_HEADING}${heading(4, 'Two tents', '7b000000-0000-4000-8000-000000000005')}`
  await withPair(
    async (pair) => {
      const { b } = pair
      const bullet = mainRow(b, CAMPING).locator('.outline-item-bullet')
      const unwraps = async (id: string, count: number): Promise<void> => {
        await rowEditor(b, id).click({ button: 'right' })
        await expect(menuItem(b, 'Move to…')).toBeVisible()
        await expect(menuItem(b, 'Unwrap')).toHaveCount(count)
        await b.keyboard.press('Escape')
        await expect(menuItem(b, 'Move to…')).toHaveCount(0)
      }
      await startUnplaced(pair)
      await gotoSection(b, 'Notebook')
      await expect(bullet).toHaveAttribute('data-glyph', 'dot')
      // Unwrap deletes the row, so it stays away while a place she can't see holds the node.
      await unwraps(CAMPING, 0)
      await unwraps(RECIPES, 1)

      await gotoSection(b, 'Network')
      await moveToRecipes(b, listed(b).locator('.block-editor-input').first())
      await gotoSection(b, 'Notebook')
      await expect(bullet).toHaveAttribute('data-glyph', 'diamond')
      await b.keyboard.press('ControlOrMeta+z')
      await expect(bullet).toHaveAttribute('data-glyph', 'dot')
    },
    { beaTree, anaTree: ANA_WITH_A_PLACE_INSIDE },
  )
})
