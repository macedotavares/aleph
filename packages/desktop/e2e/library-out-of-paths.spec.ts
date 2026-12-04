// The Library out of paths (docs/plans/library-out-of-paths.md): no path
// names Pinned, a path under a search result names where the node lives, the
// Library starting it before a page the Library holds alone (the word of
// 2026-11-16), and a pin goes with the node's last place. A jump (a pin, a
// link, Cmd+F) to a node outside the Library with one place outside it shows
// that place as the path (the answer of 2026-10-08); a node the Library
// holds, or one with no such place or several, opens with no path, and a
// path stops at the nearest node the Library holds (an answer of
// 2026-10-28).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PEOPLE = 'lp000000-0000-4000-a000-000000000001'
const OTAVIO = 'lp000000-0000-4000-a000-000000000002'
const TAREFAS = 'lp000000-0000-4000-a000-000000000003'
const GASPAR = 'lp000000-0000-4000-a000-000000000004'

// Otavio, tagged, lives in Notebook › People; his heading is written in the
// Library at the first save. Tarefas, a search node, lives in Home and is
// pinned. Gaspar is in the Library alone.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** People
${drawer(PEOPLE)}**** Otavio Sampaio  :pessoa:
${drawer(OTAVIO)}***** what he said
*** Tarefas
${drawer(TAREFAS, ':KIND: search\n')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Gaspar  :pessoa:
${drawer(GASPAR)}**** a note under Gaspar
** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${TAREFAS}][Tarefas]]
*** [[id:${OTAVIO}][Otavio Sampaio]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer('lp000000-0000-4000-a000-000000000005')}`

const pin = (page: Page, name: string) => page.locator('.sidebar-row-name', { hasText: name }).first()

test("a pin opens a node outside the Library with its one place as the path, and one the Library holds with none", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    // Tarefas lives in Home alone: the path is Home.
    await pin(page, 'Tarefas').click()
    await expect(page.locator('.hoist-title')).toHaveText('Tarefas')
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveCount(1)
    // Otavio, tagged, lives in Notebook › People besides the Library, which holds
    // him: no path.
    await pin(page, 'Otavio Sampaio').click()
    // The last title: the one before it is still fading out.
    await expect(page.locator('.hoist-title').last()).toHaveText('Otavio Sampaio')
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a search result's path names where the node lives, the Library only before a page it holds alone", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('Otavio')
    const otavio = page.locator('.global-search-item', { hasText: 'Otavio Sampaio' }).first()
    await expect(otavio.locator('.suggestion-row-crumbs')).toHaveText('Notebook › People')
    await page.locator('.global-search-input').fill('a note under')
    const note = page.locator('.global-search-item', { hasText: 'a note under Gaspar' }).first()
    await expect(note.locator('.suggestion-row-crumbs')).toHaveText('Library › Gaspar')
    // Gaspar himself, whom the Library holds: no path.
    await page.locator('.global-search-input').fill('Gaspar')
    const gaspar = page.locator('.global-search-item', { hasText: /^Gaspar/ }).first()
    await expect(gaspar.locator('.suggestion-row-title')).toHaveText('Gaspar')
    await expect(gaspar.locator('.suggestion-row-crumbs')).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

// The word, 2026-10-06: a page visited from the Library has a Library
// crumb, the way back to the list.
test('a node hoisted from the Library page has a Library crumb back to the list', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await page.locator(`.outline-item-row[data-row-block-id="${GASPAR}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Gaspar')
    const crumbs = page.locator('.breadcrumb-bar .crumb')
    await expect(crumbs).toHaveText(['Library'])

    // One level further down, the path runs on.
    await page.locator('.outline-item-row', { hasText: 'a note under Gaspar' }).first().locator('.outline-item-bullet').first().dblclick()
    await expect(crumbs).toHaveText(['Library', 'Gaspar'])

    await crumbs.first().click()
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(page.locator('.section-title', { hasText: 'Library' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a node Cmd+F opened, filed in the Library, has no Library crumb', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('a note under')
    await page.locator('.global-search-item', { hasText: 'a note under Gaspar' }).first().click()
    await expect(page.locator('.hoist-title')).toHaveText('a note under Gaspar')
    // Its path stops at Gaspar, whom the Library holds (the answer of
    // 2026-10-28), and names no Library.
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveText(['Gaspar'])
  } finally {
    await ws.close()
  }
})

// Your steps, 2026-10-06: Library, hoist a node, visit Home, Library again.
// The menu returns to the node, as Home's row does, and its Library crumb
// leads to the list.
test('the menu returns to a node hoisted from the Library, whose crumb leads to the list', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await page.locator(`.outline-item-row[data-row-block-id="${GASPAR}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Gaspar')
    await gotoSection(page, 'Notebook')
    await gotoSection(page, 'Library')
    await expect(page.locator('.hoist-title')).toHaveText('Gaspar')
    await page.locator('.breadcrumb-bar .crumb', { hasText: 'Library' }).click()
    await expect(page.locator('.section-title', { hasText: 'Library' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test("a pin goes with the node's last place, and undo brings both back", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await expect(pin(page, 'Otavio Sampaio')).toBeVisible()
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PEOPLE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('People')

    // The page's row: the sidebar's pin is a row of the same node (R4).
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${OTAVIO}"]`).first()
    await row.locator('.block-editor-input').first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    await expect(row).toHaveCount(0)
    await expect(pin(page, 'Otavio Sampaio')).toHaveCount(0)
    await expect(pin(page, 'Tarefas')).toBeVisible()

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator(`.app-main .outline-item-row[data-row-block-id="${OTAVIO}"]`).first()).toBeVisible()
    await expect(pin(page, 'Otavio Sampaio')).toBeVisible()
  } finally {
    await ws.close()
  }
})

// TASKS.md, Outliner, 2026-10-18: a row of Kickoff, which is filed in the Library with a link line under its
// day, opened from Recent with nothing above its title. A row under a
// Library node opens under that node, from Recent and from a link; a walk
// keeps the way it came (the answer of 2026-10-28).
const DAY = 'lp000000-0000-4000-a000-000000000011'
const KICKOFF = 'lp000000-0000-4000-a000-000000000012'
const MARTA = 'lp000000-0000-4000-a000-000000000013'
const UNDER_LIBRARY = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tuesday
${drawer(DAY)}**** [[id:${KICKOFF}][Kickoff]]
*** see [[id:${MARTA}][Marta]] about it
${drawer('lp000000-0000-4000-a000-000000000014')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Kickoff  :reuniao:
${drawer(KICKOFF)}**** Marta
${drawer(MARTA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** reuniao
${drawer('lp000000-0000-4000-a000-000000000015')}`

test("a row under a Library node opens under that node, from Recent and from a link", async () => {
  const ws = await launchWith(UNDER_LIBRARY)
  try {
    const { page } = ws
    const crumbs = page.locator('.breadcrumb-bar .crumb')
    // Walked to: Notebook › Tuesday › Kickoff.
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${DAY}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Tuesday'])
    await page.locator(`.outline-item-row[data-row-block-id="${KICKOFF}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Kickoff'])
    await page.locator(`.outline-item-row[data-row-block-id="${MARTA}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Marta'])
    await expect(crumbs).toHaveText(['Notebook', 'Tuesday', 'Kickoff'])

    // From Recent, under Kickoff alone.
    await crumbs.first().click()
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    const recent = page.locator('.sidebar-section', { has: page.locator('.sidebar-section-title', { hasText: 'Recent' }) })
    await recent.locator('.sidebar-row-name', { hasText: 'Marta' }).click()
    await expect(page.locator('.hoist-title')).toHaveText(['Marta'])
    await expect(crumbs).toHaveText(['Kickoff'])

    // From a link on Home, the same.
    await gotoSection(page, 'Notebook')
    while (await page.locator('.hoist-title').count() > 0) {
      await page.keyboard.press('ControlOrMeta+Shift+.')
      await page.waitForTimeout(150)
    }
    await page.locator(`.inline-link[data-link-id="${MARTA}"]`).first().click()
    await expect(page.locator('.hoist-title')).toHaveText(['Marta'])
    await expect(crumbs).toHaveText(['Kickoff'])

    // Kickoff itself, from Recent: no path.
    await recent.locator('.sidebar-row-name', { hasText: 'Kickoff' }).click()
    await expect(page.locator('.hoist-title').last()).toHaveText('Kickoff')
    await expect(crumbs).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
