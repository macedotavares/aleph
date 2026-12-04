// A link to the page you are on, inside that page (TASKS.md, 2026-10-11): on
// Dinis Avelar's page, the "Dinis Avelar" links all through his References,
// a link labelled with one of his other names too. It keeps the colour any
// link to him takes, his tag's, so you see where each row mentions the page;
// it goes nowhere, so no underline, no hover, no pointer, and a press stays
// on the page. Links to anyone else are links as ever.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const DINIS = 'af000000-0000-4000-a000-000000000001'
const CLARA = 'af000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Dinis Avelar  :amigo:
${drawer(DINIS, ':ALIASES: Dinis\n')}*** Clara Nogueira
${drawer(CLARA)}*** Dinner with [[id:${CLARA}][Clara Nogueira]] and [[id:${DINIS}][Dinis Avelar]]
${drawer('af000000-0000-4000-a000-000000000010')}*** [[id:${DINIS}][Dinis]] opens the meeting
${drawer('af000000-0000-4000-a000-000000000011')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** amigo
${drawer('af000000-0000-4000-a000-000000000020', ':COLOR: teal\n')}`

test("a page's own links keep their colour, with no underline, no hover and no pointer", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    // On Home, a link to Dinis is a link like any other, in his tag's colour.
    const style = (l: Element) => { const cs = getComputedStyle(l); return { color: cs.color, line: cs.borderBottomColor, cursor: cs.cursor } }
    const claraHome = await page.locator('.inline-link', { hasText: /^Clara Nogueira$/ }).first().evaluate(style)
    const dinisHome = await page.locator('.inline-link', { hasText: /^Dinis Avelar$/ }).first().evaluate(style)
    expect(dinisHome.color).not.toBe(claraHome.color)
    expect(dinisHome.cursor).toBe('pointer')

    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Dinis Avelar$/ }) }).first().locator('.outline-item-bullet').dblclick()
    const refs = page.locator('.references-section')
    await expect(refs.locator('.inline-link')).toHaveCount(3)
    const self = refs.locator('.inline-link', { hasText: /^Dinis Avelar$/ }).first()
    const alias = refs.locator('.inline-link', { hasText: /^Dinis$/ }).first()
    for (const link of [self, alias]) {
      const s = await link.evaluate(style)
      expect(s.color).toBe(dinisHome.color)
      expect(s.line).toBe('rgba(0, 0, 0, 0)')
      expect(s.cursor).not.toBe('pointer')
    }
    // No hover: the same under the pointer.
    await self.hover()
    await page.waitForTimeout(200)
    expect(await self.evaluate(style)).toEqual(await alias.evaluate(style))
    // A press stays on the page.
    await self.click()
    await page.waitForTimeout(400)
    await expect(page.locator('.hoist-title', { hasText: /^Dinis Avelar$/ })).toHaveCount(1)
    // A link to someone else is a link as ever: its line, its pointer, and it goes there.
    const clara = refs.locator('.inline-link', { hasText: /^Clara Nogueira$/ }).first()
    expect(await clara.evaluate(style)).toEqual(claraHome)
    await clara.click()
    await expect(page.locator('.hoist-title', { hasText: /^Clara Nogueira$/ })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
