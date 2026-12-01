// Link tints, end to end (EA6, Question 3,
// docs/plans/ea6-every-write-says-what-it-changed.md).
//
// A link takes the colour of the tags of the node it points at, from the
// tags its row's list read brought (`RowFacts.links`), and the stylesheet
// names only the nodes the window's links point at. Tagging that node, or
// trashing and restoring it, reads the list again and the link follows. A
// link on a row past a long list's first 500, which brings no facts, has
// its node's tags read once it shows.
//
// Every colour is compared against a probe element carrying the same CSS
// expression, so the assertions hold whatever the tokens' values are.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-24 Sat 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const LUNCH = 'ad000000-0000-4000-a000-000000000001'
const TRIP = 'ad000000-0000-4000-a000-000000000002'
const MARTA = 'ad000000-0000-4000-a000-000000000003'
const RIO = 'ad000000-0000-4000-a000-000000000004'
const ANA = 'ad000000-0000-4000-a000-000000000005'
const PESSOA = 'ad000000-0000-4000-a000-0000000000a1'

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`
const TAGS = `** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer(PESSOA, ':COLOR: teal\n')}`

/**
 * Home links to Marta, tagged, and to Rio, untagged, which live in the
 * Library: a change to them names no row on Home, and only the links' facts
 * read Home again. Ana is tagged, and nothing on screen links to her.
 */
const ORG = `${HEAD}*** Lunch with [[id:${MARTA}][Marta]]
${drawer(LUNCH)}*** Trip to [[id:${RIO}][Rio]]
${drawer(TRIP)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Marta  :pessoa:
${drawer(MARTA)}*** Rio
${drawer(RIO)}*** Ana  :pessoa:
${drawer(ANA)}${TAGS}`

const link = (page: Page, target: string) => page.locator(`.inline-link[data-link-id="${target}"]`).first()
const color = (page: Page, target: string) => link(page, target).evaluate((el) => getComputedStyle(el).color)
const tint = (page: Page, target: string) => link(page, target).evaluate((el) => getComputedStyle(el).getPropertyValue('--link-tint').trim())

async function resolve(page: Page, expr: string): Promise<string> {
  return page.evaluate((expr) => {
    const probe = document.createElement('span')
    probe.style.color = expr
    document.body.appendChild(probe)
    const out = getComputedStyle(probe).color
    probe.remove()
    return out
  }, expr)
}

/** A link's ink in a tag's colour, as outliner.css derives it. */
const tinted = (tag: string) => `color-mix(in oklab, var(--tag-${tag}) calc(100% - var(--tint-press)), var(--ink))`

const invoke = (page: Page, channel: string, args: Record<string, unknown>) =>
  page.evaluate(([c, a]) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph.invoke(c, a), [channel, args] as const)

test("a link takes its node's tag colour, a link to an untagged node keeps the accent, and the stylesheet names what shows", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(link(page, MARTA)).toBeVisible()
    expect(await color(page, MARTA)).toBe(await resolve(page, tinted('teal')))
    expect(await color(page, RIO)).toBe(await resolve(page, 'var(--color-accent-strong)'))
    const sheet = await page.locator('style[data-link-tints]').textContent()
    expect(sheet).toContain(MARTA)
    // Ana is tagged, and no link on screen points at her.
    expect(sheet).not.toContain(ANA)
  } finally {
    await ws.close()
  }
})

test('tagging the node a link points at tints the link, and untagging takes the tint away', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(link(page, RIO)).toBeVisible()
    const accent = await resolve(page, 'var(--color-accent-strong)')
    expect(await color(page, RIO)).toBe(accent)
    await invoke(page, 'add_tag', { blockId: RIO, tag: 'pessoa' })
    const teal = await resolve(page, tinted('teal'))
    await expect.poll(() => color(page, RIO)).toBe(teal)
    await invoke(page, 'remove_tag', { blockId: RIO, tag: 'pessoa' })
    await expect.poll(() => color(page, RIO)).toBe(accent)
  } finally {
    await ws.close()
  }
})

test('trashing the node a link points at takes its tint, and restoring it brings the tint back', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(link(page, MARTA)).toBeVisible()
    expect(await tint(page, MARTA)).not.toBe('')
    await invoke(page, 'trash_block', { blockId: MARTA })
    await expect.poll(() => tint(page, MARTA)).toBe('')
    await invoke(page, 'restore_block', { blockId: MARTA })
    await expect.poll(() => tint(page, MARTA)).not.toBe('')
  } finally {
    await ws.close()
  }
})

/** Marta first, then 519 plain rows, the last of which links to her: past the first 500 a list's read brings. */
const LONG = `${HEAD}*** Marta  :pessoa:
${drawer(MARTA)}${Array.from({ length: 519 }, (_, i) =>
  `*** ${i === 518 ? `Ask [[id:${MARTA}][Marta]]` : `r${i}`}\n${drawer(`ae000000-0000-4000-a000-${String(i).padStart(12, '0')}`)}`,
).join('')}${TAGS}`

test("a link on a row past a long list's first 500 takes its tint once it shows", async () => {
  const ws = await launchWith(LONG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.evaluate(() => { document.querySelector<HTMLElement>('.app-main')!.scrollTop = 1e9 })
    await expect(link(page, MARTA)).toBeVisible()
    const teal = await resolve(page, tinted('teal'))
    await expect.poll(() => color(page, MARTA)).toBe(teal)
  } finally {
    await ws.close()
  }
})
