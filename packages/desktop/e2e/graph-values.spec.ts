// The Graph's field values (docs/plans/graph-values.md): a value that lives
// only in its field draws no node, and its links are drawn from its row; a
// fixed field's option is hidden as the graph opens, as a tag is, and Show
// options brings it back with its lines (your answers of 2026-11-12).

import { expect, test, type Page } from '@playwright/test'
import { graphNode, graphScene, waitForGraph } from './graph.js'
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
