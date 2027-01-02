// The graph's "Show tags" switch, off on first load (TASKS.md, filed
// 2026-09-30): the tag rings and their dashed edges are hidden until the
// switch brings them back, and the choice holds for the session and, with
// the other switches and the panel, across a relaunch (the Inbox,
// 2026-11-16). A hidden
// node also leaves the forces, and the switch re-settles the visible layout
// (TASKS.md, 2026-10-01). A tagged block stays in view whatever it links
// to: its tag says it matters (decided 2026-09-30).

import { expect, test, type Page } from '@playwright/test'
import { graphNode, graphScene, waitForGraph } from './graph.js'
import { gotoSection, launchOn } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

// The app's clock starts on a day of the fixture's year, so its dates read without one (docs/plans/app-clock.md).
const NOW = '2026-09-30T10:00:00'
const launch = launchOn(NOW)

const STAMP = '[2026-09-30 Wed 09:00]'
const { drawer } = madeAt(STAMP)
const ANA = 'ee000000-0000-4000-a000-000000000001'
const RUI = 'ee000000-0000-4000-a000-000000000002'
const EVA = 'ee000000-0000-4000-a000-000000000003'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** Rui knows [[id:${ANA}][Ana]]
${drawer(RUI)}*** Eva  :person:
${drawer(EVA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const switchRow = (page: Page, label: string) =>
  page.locator('.graph-control-row', { hasText: label })

const shown = (page: Page, id: string) => expect.poll(async () => !(await graphNode(page, id)).hidden)
const matches = (page: Page) => expect.poll(async () => (await graphScene(page)).nodes.filter(n => n.match).length)
const dashedShown = (page: Page) =>
  expect.poll(async () => (await graphScene(page)).edges.filter(e => e.kind === 'supertag' && !e.hidden).length)

test('tags are hidden as the graph opens, come back with the switch, and stay for the session', async () => {
  const ws = await launch(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const scene = await waitForGraph(page)
    await shown(page, ANA).toBe(true)
    expect(scene.nodes.filter(n => n.id === 'tag:person')).toHaveLength(1)
    await shown(page, 'tag:person').toBe(false)
    expect(scene.edges.filter(e => e.kind === 'supertag').length).toBeGreaterThan(0)
    await dashedShown(page).toBe(0)
    // Eva is linked to nothing, and stays.
    await shown(page, EVA).toBe(true)

    // Searching for the tag's name finds nothing while it is hidden.
    await page.locator('.graph-search-input').fill('person')
    await matches(page).toBe(0)
    await page.locator('.graph-search-input').fill('')

    // Ana's one link is from Rui, who is untagged: with both switches off,
    // Ana stays too, and search skips Rui.
    await switchRow(page, 'Show untagged').click()
    await shown(page, RUI).toBe(false)
    await shown(page, ANA).toBe(true)
    await page.locator('.graph-search-input').fill('Rui')
    await matches(page).toBe(0)
    await page.locator('.graph-search-input').fill('')
    await switchRow(page, 'Show untagged').click()

    const toggle = switchRow(page, 'Show tags')
    await expect(toggle.locator('.switch')).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await shown(page, 'tag:person').toBe(true)
    await dashedShown(page).toBeGreaterThan(0)

    await gotoSection(page, 'Notebook')
    await gotoSection(page, 'Graph')
    await shown(page, 'tag:person').toBe(true)
  } finally {
    await ws.close()
  }
})

test('a relaunch brings back the switches and the panel as you left them, and starts the search empty', async () => {
  const ws = await launch(ORG)
  try {
    let { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    const SWITCHES = ['Show tags', 'Show untagged', 'Show days']
    const states = (p: Page) =>
      Promise.all(SWITCHES.map(label => switchRow(p, label).locator('.switch').getAttribute('aria-checked')))
    // Each from its first-launch state to the other.
    await expect.poll(() => states(page)).toEqual(['false', 'true', 'true'])
    for (const label of SWITCHES) await switchRow(page, label).click()
    await expect.poll(() => states(page)).toEqual(['true', 'false', 'false'])
    await page.locator('.graph-search-input').fill('Ana')
    await page.locator('.graph-controls-header').click()
    await expect(page.locator('.graph-controls')).toHaveClass(/graph-controls--collapsed/)

    page = await ws.relaunch()
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await expect(page.locator('.graph-controls')).toHaveClass(/graph-controls--collapsed/)
    await page.locator('.graph-controls-header').click()
    await expect.poll(() => states(page)).toEqual(['true', 'false', 'false'])
    await expect(page.locator('.graph-search-input')).toHaveValue('')
    // What the graph draws follows them: the tag's node shows, Rui, untagged, doesn't.
    await shown(page, 'tag:person').toBe(true)
    await shown(page, RUI).toBe(false)
  } finally {
    await ws.close()
  }
})

test('"Show in graph" on an untagged block turns "Show untagged" on', async () => {
  const ws = await launch(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    const untagged = switchRow(page, 'Show untagged')
    await untagged.click()
    await expect(untagged.locator('.switch')).toHaveAttribute('aria-checked', 'false')

    await gotoSection(page, 'Notebook')
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Rui knows/ }) })
      .first()
      .locator('.block-editor-input')
      .first()
      .click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()

    await shown(page, RUI).toBe(true)
    await expect(untagged.locator('.switch')).toHaveAttribute('aria-checked', 'true')
  } finally {
    await ws.close()
  }
})

// The Graph can leave out day nodes. A day
// a row links to is a node; Show days leaves it out with its edges, and
// "Show in graph" on the day brings it back.
const DAY = 'ee000000-0000-4000-a000-000000000004'
const MEETING = 'ee000000-0000-4000-a000-000000000005'
const WITH_DAY = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kickoff on [[id:${DAY}][Tuesday, 29 September]]  :person:
${drawer(MEETING)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-29 Tuesday
${drawer(DAY)}****** a row on the day
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

test('"Show days" leaves the calendar\'s days out with their edges, and "Show in graph" on a day brings them back', async () => {
  const ws = await launch(WITH_DAY)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await shown(page, DAY).toBe(true)
    const dayEdges = () =>
      expect.poll(async () => (await graphScene(page)).edges.filter(e => (e.source === DAY || e.target === DAY) && !e.hidden).length)
    await dayEdges().toBeGreaterThan(0)

    const days = switchRow(page, 'Show days')
    await expect(days.locator('.switch')).toHaveAttribute('aria-checked', 'true')
    await days.click()
    await shown(page, DAY).toBe(false)
    await dayEdges().toBe(0)
    await shown(page, MEETING).toBe(true)

    // A day asked for in the graph turns the switch back on.
    await gotoSection(page, 'Notebook')
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Kickoff on/ }) })
      .first()
      .locator(`.inline-link[data-link-id="${DAY}"]`)
      .click()
    const title = page.locator('.hoist-title, .section-title').first()
    await expect(title).toHaveText('Tuesday, 29 September')
    await title.click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()
    await shown(page, DAY).toBe(true)
    await expect(days.locator('.switch')).toHaveAttribute('aria-checked', 'true')
  } finally {
    await ws.close()
  }
})

test('flipping a switch re-arranges the layout, not just what is drawn', async () => {
  const ws = await launch(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await page.waitForTimeout(2500) // the first layout settles

    const read = async () => {
      const scene = await graphScene(page)
      return [ANA, EVA].map(id => {
        const n = present(scene.nodes.find(n => n.id === id))
        return [n.x, n.y] as [number, number]
      })
    }
    const before = await read()
    await switchRow(page, 'Show tags').click()
    await page.waitForTimeout(2000) // the reflow settles
    const after = await read()
    // The tag's links join the forces and pull Ana and Eva toward their
    // shared ring.
    const moved = before.map((p, i) => Math.hypot(present(after[i])[0] - p[0], present(after[i])[1] - p[1]))
    expect(Math.max(...moved)).toBeGreaterThan(1)
  } finally {
    await ws.close()
  }
})
