// The Graph's field values (docs/plans/graph-values.md): a value that lives
// only in its field draws no node, and its links are drawn from its row. A
// fixed field's option is drawn as any value is (backlog #2139): an untagged
// block, shown or hidden by Show untagged, its lines named by its field, and
// the card's line filter hides it with its lines. An untagged node whose
// lines the filter all leaves out goes with them and keeps its place; one a
// link in text joins too stays.

import { expect, test, type Page } from '@playwright/test'
import { graphCamera, graphNode, graphScene, waitForGraph, waitForSettled, worldPositions } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-11-12 Thu 09:00]'
const { drawer } = madeAt(STAMP)
const ANA = 'ef000000-0000-4000-a000-000000000001'
const FILM = 'ef000000-0000-4000-a000-000000000002'
const ITEM = 'ef000000-0000-4000-a000-000000000003'
const TODO = 'ef000000-0000-4000-a000-000000000004'
const CALL = 'ef000000-0000-4000-a000-000000000005'
const BEA = 'ef000000-0000-4000-a000-000000000006'
const RUI = 'ef000000-0000-4000-a000-000000000007'
const def = (n: number) => `ef000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

// Bea, untagged, is the call's owner, and the call's text links to her too;
// Todo, the Status option the thing picked, and Rui, the film's helper, have
// no line but their field's.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** In the Mood for Love  :film:
${drawer(FILM, `:director: Directed by [[id:${ANA}][Ana]]\n:helper: [[id:${RUI}][Rui]]\n`)}*** Fix the thing  :task:
${drawer(ITEM, `:commit: 4539f4ee\n:status: [[id:${TODO}][Todo]]\n`)}*** Call [[id:${BEA}][Bea]] back  :task:
${drawer(CALL, `:owner: [[id:${BEA}][Bea]]\n`)}*** Bea
${drawer(BEA)}*** Rui
${drawer(RUI)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
*** film
*** task
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** director
${drawer(def(1), ':TYPE: free\n')}*** commit
${drawer(def(2), ':TYPE: free\n')}*** status
${drawer(def(3), ':TYPE: free\n:VALUES: fixed\n')}**** Options
${drawer(def(4), ':KIND: options\n')}***** Todo
${drawer(TODO)}*** owner
${drawer(def(5), ':TYPE: free\n')}*** helper
${drawer(def(6), ':TYPE: free\n')}`

const switchRow = (page: Page, label: string) => page.locator('.graph-control-row', { hasText: label })
const shown = (page: Page, id: string) => expect.poll(async () => !(await graphNode(page, id)).hidden)

/** The card's row by its whole label. */
const cardRow = (page: Page, label: string) =>
  page.locator('.graph-control-row').filter({ has: page.locator('.graph-control-label', { hasText: new RegExp(`^${label}$`) }) })
const lineHidden = (page: Page, source: string, target: string) =>
  expect.poll(async () => (await graphScene(page)).edges.find(e => e.source === source && e.target === target)?.hidden)

test("a field's values draw no node, and an option shows as the graph opens, with its line", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const scene = await waitForGraph(page)
    // The rows, their tags, Bea and the option: "4539f4ee" and "Directed by
    // Ana" have no node, and the film's line reaches Ana.
    expect(scene.nodes.map(n => n.id).sort()).toEqual([ANA, BEA, CALL, FILM, ITEM, RUI, TODO, 'tag:film', 'tag:person', 'tag:task'].sort())
    expect(scene.edges.some(e => e.source === FILM && e.target === ANA && e.kind === 'link')).toBe(true)
    // The option and its line from the row show, and the card has no switch of its own for options.
    await shown(page, TODO).toBe(true)
    await lineHidden(page, ITEM, TODO).toBe(false)
    await expect(cardRow(page, 'Show untagged')).toHaveCount(1)
    await expect(page.locator('.graph-control-row', { hasText: 'Show options' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("unticking an option's field hides the option with its line, in place, and ticking it brings both back", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForSettled(page)
    await shown(page, TODO).toBe(true)
    const before = await worldPositions(page)
    const properties = cardRow(page, 'Properties').locator('.settings-row-value')
    const status = page.locator('.picker-popover .picker-item', { hasText: 'status' })

    await properties.click()
    await status.click()
    await shown(page, TODO).toBe(false)
    await lineHidden(page, ITEM, TODO).toBe(true)
    // The thing keeps its other lines, and no node moved.
    await shown(page, ITEM).toBe(true)
    expect(await worldPositions(page)).toEqual(before)

    await status.click()
    await shown(page, TODO).toBe(true)
    await lineHidden(page, ITEM, TODO).toBe(false)
    expect(await worldPositions(page)).toEqual(before)
  } finally {
    await ws.close()
  }
})

test('Show properties off hides an untagged value whose lines are all properties, and keeps one a text link joins too', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForSettled(page)
    await shown(page, TODO).toBe(true)
    await shown(page, BEA).toBe(true)
    const before = await worldPositions(page)
    const toggle = cardRow(page, 'Show properties').locator('.switch')

    await toggle.click()
    await shown(page, TODO).toBe(false)
    await lineHidden(page, ITEM, TODO).toBe(true)
    // The call's text links to Bea: her line stays, and she with it.
    await lineHidden(page, CALL, BEA).toBe(false)
    expect((await graphNode(page, BEA)).hidden).toBe(false)
    expect(await worldPositions(page)).toEqual(before)

    await toggle.click()
    await shown(page, TODO).toBe(true)
    await lineHidden(page, ITEM, TODO).toBe(false)
  } finally {
    await ws.close()
  }
})

// A search whose matches the switches all hide finds nothing on screen
// (a name typed whose node a switch hid left the view where the earlier
// letters had framed rows with nothing of it): the view goes back to where it stood before the search moved it,
// and a line under the field says which switch hides the match. With the
// switch on, the search goes to it; cleared, the camera stays.
test('a search whose match a switch hides goes back to where it began and says which switch', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    // Show untagged off: the option, untagged, goes with Bea.
    await switchRow(page, 'Show untagged').click()
    await shown(page, TODO).toBe(false)
    await waitForSettled(page)
    const input = page.locator('.graph-search-input')
    const hint = page.locator('.graph-search-hidden')
    const before = await graphCamera(page)
    const near = (a: { k: number; x: number; y: number }, b: { k: number; x: number; y: number }) =>
      Math.abs(a.k - b.k) < 0.01 && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1

    // "T" finds the task's row and tag, on screen, and the view frames them.
    await input.click()
    await input.pressSequentially('T')
    await expect.poll(async () => near(await graphCamera(page), before)).toBe(false)
    await expect(hint).toHaveCount(0)
    // "Todo" finds the option alone, hidden: back where it began, and why.
    await input.pressSequentially('odo')
    await expect(hint).toHaveText('Todo is hidden: Show untagged is off')
    await expect.poll(async () => near(await graphCamera(page), before)).toBe(true)
    expect((await graphScene(page)).searching).toBe(false)

    // The switch on, the search finds it on screen and goes to it.
    await switchRow(page, 'Show untagged').click()
    await expect(hint).toHaveCount(0)
    await expect.poll(async () => (await graphScene(page)).searching).toBe(true)
    await expect.poll(async () => near(await graphCamera(page), before)).toBe(false)
    const found = await graphCamera(page)
    // Cleared, the camera stays on what it found.
    await input.fill('')
    await expect.poll(async () => (await graphScene(page)).searching).toBe(false)
    expect(near(await graphCamera(page), found)).toBe(true)
  } finally {
    await ws.close()
  }
})

// The search treats a node the line filter hides as one a switch hides
// (backlog #2139): it lights nothing, and the line under the field names
// Show properties, or the property unticked.
test('a search whose match the line filter hides says Show properties is off, or which property is unticked', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForSettled(page)
    const input = page.locator('.graph-search-input')
    const hint = page.locator('.graph-search-hidden')
    const toggle = cardRow(page, 'Show properties').locator('.switch')

    await toggle.click()
    await shown(page, TODO).toBe(false)
    await input.fill('Todo')
    await expect(hint).toHaveText('Todo is hidden: Show properties is off')
    expect((await graphScene(page)).searching).toBe(false)

    await toggle.click()
    await expect(hint).toHaveCount(0)
    await expect.poll(async () => (await graphScene(page)).searching).toBe(true)
    await cardRow(page, 'Properties').locator('.settings-row-value').click()
    const status = page.locator('.picker-popover .picker-item', { hasText: 'status' })
    await status.click()
    // The property by its own name, as the workspace writes it.
    await expect(hint).toHaveText('Todo is hidden: status is unticked')
    expect((await graphScene(page)).searching).toBe(false)
    await status.click()
    await expect(hint).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// "Show in graph" lifts what hides its node, the line filter included
// (backlog #2139): Show properties comes on, and the property of its line is
// ticked again. Both stay so, as a switch turned on so stays.
test('"Show in graph" on a node the line filter hides turns Show properties on and ticks its property', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForSettled(page)
    const properties = cardRow(page, 'Properties').locator('.settings-row-value')
    const toggle = cardRow(page, 'Show properties').locator('.switch')
    await properties.click()
    await page.locator('.picker-popover .picker-item', { hasText: 'helper' }).click()
    await shown(page, RUI).toBe(false)
    await page.keyboard.press('Escape')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    await gotoSection(page, 'Notebook')
    // Rui's row in Home: its text, then the count of its places.
    await page.locator('.app-main .outline-item-row', { hasText: /^Rui\d*$/ }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()
    await waitForGraph(page)
    await shown(page, RUI).toBe(true)
    await lineHidden(page, FILM, RUI).toBe(false)
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(properties).toContainText('All')
  } finally {
    await ws.close()
  }
})
