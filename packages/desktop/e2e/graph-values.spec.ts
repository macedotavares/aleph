// The Graph's field values (docs/plans/graph-values.md): a value that lives
// only in its field draws no node, and its links are drawn from its row; a
// fixed field's option is hidden as the graph opens, as a tag is, and Show
// options brings it back with its lines (your answers of 2026-11-12).

import { expect, test, type Page } from '@playwright/test'
import { graphCamera, graphNode, graphScene, waitForGraph, waitForSettled } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-12 Thu 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ANA = 'ef000000-0000-4000-a000-000000000001'
const FILM = 'ef000000-0000-4000-a000-000000000002'
const ITEM = 'ef000000-0000-4000-a000-000000000003'
const TODO = 'ef000000-0000-4000-a000-000000000004'
const def = (n: number) => `ef000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** In the Mood for Love  :film:
${drawer(FILM, `:director: Directed by [[id:${ANA}][Ana]]\n`)}*** Fix the thing  :task:
${drawer(ITEM, `:commit: 5ae0c18f\n:status: [[id:${TODO}][Todo]]\n`)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
*** film
*** task
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** director
${drawer(def(1), ':TYPE: text\n')}*** commit
${drawer(def(2), ':TYPE: text\n')}*** status
${drawer(def(3), ':TYPE: text\n:VALUES: fixed\n')}**** Options
${drawer(def(4), ':KIND: options\n')}***** Todo
${drawer(TODO)}`

const switchRow = (page: Page, label: string) => page.locator('.graph-control-row', { hasText: label })
const shown = (page: Page, id: string) => expect.poll(async () => !(await graphNode(page, id)).hidden)

test("a field's values draw no node, and an option waits for Show options", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const scene = await waitForGraph(page)
    // The rows, their tags and the option: "5ae0c18f" and "Directed by Ana"
    // have no node, and the film's line reaches Ana.
    expect(scene.nodes.map(n => n.id).sort()).toEqual([ANA, FILM, ITEM, TODO, 'tag:film', 'tag:person', 'tag:task'].sort())
    expect(scene.edges.some(e => e.source === FILM && e.target === ANA && e.kind === 'link')).toBe(true)

    // The option, and its line from the row, wait for the switch.
    const toggle = switchRow(page, 'Show options')
    await expect(toggle.locator('.switch')).toHaveAttribute('aria-checked', 'false')
    await shown(page, TODO).toBe(false)
    const optionLine = async () => (await graphScene(page)).edges.find(e => e.source === ITEM && e.target === TODO)?.hidden
    await expect.poll(optionLine).toBe(true)
    await toggle.click()
    await shown(page, TODO).toBe(true)
    await expect.poll(optionLine).toBe(false)
  } finally {
    await ws.close()
  }
})

// A search whose matches the switches all hide finds nothing on screen
// (your Inbox, 2026-11-15: "terminado", an option, with Show options off,
// left the view where the earlier letters had framed rows with nothing of
// it): the view goes back to where it stood before the search moved it,
// and a line under the field says which switch hides the match. With the
// switch on, the search goes to it; cleared, the camera stays.
test('a search whose match a switch hides goes back to where it began and says which switch', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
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
    await expect(hint).toHaveText('Todo is hidden: Show options is off')
    await expect.poll(async () => near(await graphCamera(page), before)).toBe(true)
    expect((await graphScene(page)).searching).toBe(false)

    // The switch on, the search finds it on screen and goes to it.
    await switchRow(page, 'Show options').click()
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
