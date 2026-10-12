// A search clause's parts (2026-10-11): a date's chip, pill, picker and
// quick picks centre on the selects beside them, as every other clause's
// values do (they sat 3px high); and a tag clause's tags are the rows' tag
// chips, with the tag's icon and colour.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-11 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const SEARCH = 'sl000000-0000-4000-a000-000000000001'
const QUERY = JSON.stringify({
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['red'] },
      { kind: 'property', key: 'due', op: 'gt', values: [{ type: 'date', raw: '', dateConstant: 'today' }] },
      { kind: 'property', key: 'due', op: 'lt', values: [{ type: 'date', raw: '2026-10-20' }] },
      { kind: 'time', field: 'edited', op: 'after', date: 'today' },
    ],
  },
})

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Clauses
${drawer(SEARCH, `:KIND: search\n:QUERY: ${QUERY}\n`)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** red
${drawer('sl000000-0000-4000-a000-000000000010', ':COLOR: red\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** due
${drawer('sl000000-0000-4000-a000-000000000020', ':TYPE: date\n:MULTI: false\n')}`

test("a clause's parts centre on its selects, and its tags are the rows' tag chips", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()

    // Every part of each date clause centres on the clause's first select.
    const offsets = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.date-property-row')].map((row) => {
        const mid = (el: Element) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }
        const clause = row.closest('.search-clause-row, .search-clause')!
        const select = mid(clause.querySelector('select')!)
        const parts = [...row.children].filter((el) => el.getBoundingClientRect().height > 0)
        return Math.max(...parts.map((el) => Math.abs(mid(el) - select)))
      }),
    )
    expect(offsets).toHaveLength(3)
    for (const off of offsets) expect(off).toBeLessThanOrEqual(0.5)

    // The tag is a tag chip: its icon, its name, the tag's colour.
    const tag = page.locator('.search-clause-values .block-tag').first()
    await expect(tag.locator('.block-tag-icon')).toHaveCount(1)
    await expect(tag.locator('.block-tag-name')).toHaveText('red')
    const tint = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--tag-red)'
      document.body.appendChild(probe)
      const out = getComputedStyle(probe).color
      probe.remove()
      return out
    })
    await expect(tag.locator('.block-tag-name')).toHaveCSS('color', tint)
  } finally {
    await ws.close()
  }
})
