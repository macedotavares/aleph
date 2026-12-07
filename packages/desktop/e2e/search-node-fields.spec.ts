/**
 * A search node takes its tags' fields as any node does: its Properties
 * above its setup, on its row and on its page, and a value it is given
 * lands in its drawer beside its query (2026-10-11: a search node tagged
 * #pesquisa showed no Properties).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, openFieldFromTray, type Workspace, workspaceText } from './workspace.js'
import { valueLines } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-11 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const SEARCH = 's1000000-0000-4000-a000-000000000001'
const SUBJECT = 's1000000-0000-4000-a000-000000000010'
const OWNER = 's1000000-0000-4000-a000-000000000011'
const QUERY = '{"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["todo"]}]}}'
const id = (n: number) => `s1000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Open tasks  :research:
${drawer(SEARCH, `:KIND: search\n:QUERY: ${QUERY}\n:subject: Phase 2\n`)}*** Buy milk  :todo:
${drawer(id(1))}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** research
${drawer(id(2))}**** Fields
${drawer(id(3), ':KIND: fields\n')}***** [[ref:${SUBJECT}][subject]]
***** [[ref:${OWNER}][owner]]
*** todo
${drawer(id(4))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** subject
${drawer(SUBJECT, ':TYPE: free\n:MULTI: false\n')}*** owner
${drawer(OWNER, ':TYPE: free\n:MULTI: false\n')}`

const org = (ws: Workspace) => workspaceText(ws.dir)
const searchRow = (page: Page) => page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"]`).first()

/** Top edges, in order down the page, of the Properties, the setup and the first result. */
function order(page: Page, scope: string) {
  return page.evaluate((scope) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const root = inPage(document.querySelector(scope))
    const top = (sel: string) => root.querySelector(sel)?.getBoundingClientRect().top ?? null
    const result = [...root.querySelectorAll('.block-editor-input')].find((e) => e.textContent === 'Buy milk')
    return { props: top('.property-table'), setup: top('.search-setup-panel'), result: result?.getBoundingClientRect().top ?? null }
  }, scope)
}

test("a tagged search node shows its fields above its setup, on its row and on its page", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await searchRow(page).locator('.outline-item-bullet').first().click()
    const rowScope = `.outline-item:has(> .outline-item-row[data-row-block-id="${SEARCH}"]) > .outline-item-children`
    await expect(page.locator(`${rowScope} .property-table`)).toContainText('Phase 2')
    await expect(page.locator(`${rowScope} .search-setup-panel`)).toBeVisible()
    const onRow = await order(page, rowScope)
    expect(present(onRow.props)).toBeLessThan(present(onRow.setup))
    expect(present(onRow.setup)).toBeLessThan(present(onRow.result))

    await searchRow(page).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Open tasks')
    await expect(page.locator('.property-table')).toContainText('Phase 2')
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    const onPage = await order(page, 'body')
    expect(present(onPage.props)).toBeLessThan(present(onPage.setup))
    expect(present(onPage.setup)).toBeLessThan(present(onPage.result))
  } finally {
    await ws.close()
  }
})

test("a value given to a search node's field lands in its drawer beside its query", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await searchRow(page).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Open tasks')
    await openFieldFromTray(page, 'Owner')
    await page.keyboard.type('Ana')
    await expect(page.locator('.property-table')).toContainText('Ana')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    const drawerOf = () => {
      const text = org(ws)
      const at = text.indexOf(`:ID: ${SEARCH}`)
      return text.slice(at, text.indexOf(':END:', at))
    }
    // A typed value is its own node, written in the search node's Properties
    // outline as on any node (docs/plans/fields-as-rows.md); its query stays
    // in its drawer.
    const values = () => valueLines(org(ws), SEARCH)
    await expect.poll(values).toMatch(/^owner: (\[\[id:[^\]]+\]\[)?Ana(\]\])?\n/mu)
    expect(drawerOf()).toContain(`:QUERY: ${QUERY}`)
    expect(values()).toMatch(/^subject: .*Phase 2/mu)

    // And it reads back.
    const next = await ws.reopen()
    await gotoSection(next, 'Notebook')
    await next.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().dblclick()
    await expect(next.locator('.property-table')).toContainText('Ana')
    await expect(next.locator('.property-table')).toContainText('Phase 2')
  } finally {
    await ws.close()
  }
})
