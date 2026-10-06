// The Library out of paths (docs/plans/library-out-of-paths.md): no trail
// names the Library or Pinned, a pin opens with no trail, a path under a
// search result names where the node lives, and a pin goes with the node's
// last place.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PEOPLE = 'lp000000-0000-4000-a000-000000000001'
const JOSE = 'lp000000-0000-4000-a000-000000000002'
const TAREFAS = 'lp000000-0000-4000-a000-000000000003'
const ZEFERINO = 'lp000000-0000-4000-a000-000000000004'

// José, tagged, lives in Home › People; his heading is written in the
// Library at the first save. Tarefas, a search node, lives in Home and is
// pinned. Zeferino is in the Library alone.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** People
${drawer(PEOPLE)}**** José Silva  :pessoa:
${drawer(JOSE)}***** what he said
*** Tarefas
${drawer(TAREFAS, ':KIND: search\n')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Zeferino  :pessoa:
${drawer(ZEFERINO)}**** a note under Zeferino
** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${TAREFAS}][Tarefas]]
*** [[id:${JOSE}][José Silva]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer('lp000000-0000-4000-a000-000000000005')}`

const pin = (page: Page, name: string) => page.locator('.sidebar-pinned-title', { hasText: name }).first()

test('a pin opens its node with no trail', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await pin(page, 'Tarefas').click()
    await expect(page.locator('.hoist-title')).toHaveText('Tarefas')
    await expect(page.locator('.breadcrumb-bar')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a search result's path names where the node lives, never the Library", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.keyboard.press('Meta+f')
    await page.locator('.global-search-input').fill('José')
    const jose = page.locator('.global-search-item', { hasText: 'José Silva' }).first()
    await expect(jose.locator('.suggestion-row-crumbs')).toHaveText('Home › People')
    await page.locator('.global-search-input').fill('a note under')
    const note = page.locator('.global-search-item', { hasText: 'a note under Zeferino' }).first()
    await expect(note.locator('.suggestion-row-crumbs')).toHaveText('Zeferino')
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('a node hoisted from the Library page shows no Library, and unhoists back to it', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await page.locator(`.outline-item-row[data-row-block-id="${ZEFERINO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Zeferino')
    await expect(page.locator('.breadcrumb-bar')).toHaveCount(0)

    // Up the stack: the Library page, where the hoist came from.
    await page.locator('.hoist-title').click()
    await page.keyboard.press('Meta+Shift+.')
    await expect(page.locator('.section-title', { hasText: 'Library' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

// Your steps, 2026-10-06: Library, hoist a node, visit Home, Library again.
test('the menu opens the Library on its list after a node hoisted from it', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await page.locator(`.outline-item-row[data-row-block-id="${ZEFERINO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Zeferino')
    await gotoSection(page, 'Home')
    await gotoSection(page, 'Library')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(page.locator('.section-title', { hasText: 'Library' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test("a pin goes with the node's last place, and undo brings both back", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await expect(pin(page, 'José Silva')).toBeVisible()
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${PEOPLE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('People')

    const row = page.locator(`.outline-item-row[data-row-block-id="${JOSE}"]`).first()
    await row.locator('.block-editor-input').first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    await expect(row).toHaveCount(0)
    await expect(pin(page, 'José Silva')).toHaveCount(0)
    await expect(pin(page, 'Tarefas')).toBeVisible()

    await page.mouse.click(1200, 900)
    await page.keyboard.press('Meta+z')
    await expect(page.locator(`.outline-item-row[data-row-block-id="${JOSE}"]`).first()).toBeVisible()
    await expect(pin(page, 'José Silva')).toBeVisible()
  } finally {
    await ws.close()
  }
})
