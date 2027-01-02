// A search clause's parts (2026-10-11): a date's chip, picker and quick
// picks centre on the selects beside them, as every other clause's values do
// (they sat 3px high); a tag is a value chip, its label alone; and each
// chip's cross centres on its label's lowercase (it sat 2px high).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-11 Sun 09:00]'
const { drawer } = madeAt(STAMP)
const SEARCH = 'sl000000-0000-4000-a000-000000000001'
const QUERY = JSON.stringify({
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['red'] },
      { kind: 'property', key: 'due', op: 'gt', values: [{ type: 'date', raw: '', dateConstant: 'today' }] },
      { kind: 'property', key: 'due', op: 'lt', values: [{ type: 'date', raw: '2026-10-20' }] },
      { kind: 'time', field: 'edited', op: 'after', date: 'today' },
      // The day the search sits on (#1587): its chip centres as today's does.
      { kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: '', dateConstant: 'this-day' }] },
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

test("a clause's parts centre on its selects, a tag is a value chip, and a chip's cross centres on its label", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()

    // Every part of each date clause centres on the clause's first select.
    const offsets = await page.evaluate(() =>
      { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return [...document.querySelectorAll<HTMLElement>('.date-property-row')].map((row) => {
        const mid = (el: Element) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }
        const clause = inPage(row.closest('.search-clause-row, .search-clause'))
        const select = mid(inPage(clause.querySelector('.select')))
        const parts = [...row.children].filter((el) => el.getBoundingClientRect().height > 0)
        return Math.max(...parts.map((el) => Math.abs(mid(el) - select)))
      }) },
    )
    expect(offsets).toHaveLength(4)
    for (const off of offsets) expect(off).toBeLessThanOrEqual(0.5)

    // A tag is a chosen value like any: the label alone, in the value chip
    // (2026-10-11: the rows' tag chip, for a day, until your look).
    const tag = page.locator('.search-clause-values .search-clause-chip').first()
    await expect(tag).toHaveText('red')
    await expect(tag.locator('.block-tag-icon')).toHaveCount(0)

    // Each chip's cross centres on its label's x-height, as the letters do.
    const misses = await page.evaluate(() =>
      { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return [...document.querySelectorAll<HTMLElement>('.search-clause-chip')].map((chip) => {
        const text = inPage([...chip.childNodes].find((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== ''))
        const range = document.createRange()
        range.selectNodeContents(text)
        const line = range.getBoundingClientRect()
        const cs = getComputedStyle(chip)
        const ctx = inPage(document.createElement('canvas').getContext('2d'))
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        const m = ctx.measureText('x')
        const baseline = line.top + (line.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent
        const xMid = baseline - m.actualBoundingBoxAscent / 2
        const svg = inPage(chip.querySelector<SVGSVGElement>('.search-clause-chip-remove svg'))
        const box = svg.getBoundingClientRect()
        const ink = (svg.querySelector('path') as SVGGraphicsElement).getBBox()
        // A viewBox-less svg answers null here, which the lib types do not say.
        const vb = svg.viewBox.baseVal as SVGRect | null
        const scale = box.height / (vb !== null && vb.height !== 0 ? vb.height : box.height)
        return Math.abs(box.top + (ink.y - (vb ? vb.y : 0) + ink.height / 2) * scale - xMid)
      }) },
    )
    expect(misses.length).toBeGreaterThan(3)
    for (const miss of misses) expect(miss).toBeLessThanOrEqual(0.5)
  } finally {
    await ws.close()
  }
})
