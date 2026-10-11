// A link to the page you are on, inside that page, is drawn in the muted ink
// (TASKS.md, 2026-10-11): on Marcos Alves's page the "Marcos Alves" links all
// through his References tell nothing new, and a link labelled with one of
// his other names is the same link. It goes nowhere: no hover, no pointer,
// a press stays on the page. Links to anyone else keep their colour.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MARCOS = 'af000000-0000-4000-a000-000000000001'
const MARTA = 'af000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Marcos Alves
${drawer(MARCOS, ':ALIASES: Marcos\n')}*** Marta Pereira
${drawer(MARTA)}*** Dinner with [[id:${MARTA}][Marta Pereira]] and [[id:${MARCOS}][Marcos Alves]]
${drawer('af000000-0000-4000-a000-000000000010')}*** [[id:${MARCOS}][Marcos]] opens the meeting
${drawer('af000000-0000-4000-a000-000000000011')}`

/** A colour, as the page resolves the CSS expression. */
async function resolve(page: Page, expr: string): Promise<string> {
  return page.evaluate((e) => {
    const probe = document.createElement('span')
    probe.style.color = e
    document.querySelector('.outliner, #root')!.appendChild(probe)
    const c = getComputedStyle(probe).color
    probe.remove()
    return c
  }, expr)
}

test("a page's own links are muted in it, others keep their colour", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    // On Home, a link to Marcos is a link like any other.
    const accent = await page.locator('.inline-link', { hasText: /^Marta Pereira$/ }).first().evaluate((l) => getComputedStyle(l).color)
    expect(await page.locator('.inline-link', { hasText: /^Marcos Alves$/ }).first().evaluate((l) => getComputedStyle(l).color)).toBe(accent)

    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Marcos Alves$/ }) }).first().locator('.outline-item-bullet').dblclick()
    const refs = page.locator('.references-section')
    await expect(refs.locator('.inline-link')).toHaveCount(3)
    const muted = await resolve(page, 'var(--ink-muted)')
    const colour = (name: RegExp) => refs.locator('.inline-link', { hasText: name }).first().evaluate((l) => getComputedStyle(l).color)
    expect(await colour(/^Marcos Alves$/)).toBe(muted)
    expect(await colour(/^Marcos$/)).toBe(muted)
    expect(await colour(/^Marta Pereira$/)).toBe(accent)

    // It goes nowhere: no hover, no pointer, and a press stays on the page.
    const self = refs.locator('.inline-link', { hasText: /^Marcos Alves$/ }).first()
    const line = await self.evaluate((l) => getComputedStyle(l).borderBottomColor)
    await self.hover()
    await page.waitForTimeout(200)
    expect(await self.evaluate((l) => getComputedStyle(l).borderBottomColor)).toBe(line)
    expect(await self.evaluate((l) => getComputedStyle(l).cursor)).not.toBe('pointer')
    expect(await colour(/^Marcos Alves$/)).toBe(muted)
    await self.click()
    await page.waitForTimeout(400)
    await expect(page.locator('.hoist-title')).toHaveText('Marcos Alves')
    await expect(refs.locator('.inline-link')).toHaveCount(3)
    // A link to someone else still goes there.
    await refs.locator('.inline-link', { hasText: /^Marta Pereira$/ }).first().click()
    await expect(page.locator('.hoist-title', { hasText: /^Marta Pereira$/ })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
