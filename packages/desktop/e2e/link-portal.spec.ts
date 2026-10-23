// Link portals (Alt+click a link): switching targets, and inside References.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ALPHA = 'aa000000-0000-4000-a000-0000000007a1'
const BETA = 'aa000000-0000-4000-a000-0000000007b1'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Host [[id:${ALPHA}][Alpha]] and [[id:${BETA}][Beta]]
*** Alpha
${drawer(ALPHA)}**** alpha child
*** Beta
${drawer(BETA)}**** beta child
`

const portalTitle = (page: import('playwright').Page) =>
  page.locator('.portal-view .outline-item-row').first().locator('.block-editor-input, .pill-widget').first()

test('Alt+click on a second link swaps the portal, text and all', async () => {
  // Filed 2026-09-26: the children and properties followed, the text still
  // read the first target's. An editor seeds its text on mount.
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const host = page.locator('.outline-item-row', { hasText: /^Host/ }).first()
    await host.locator('.inline-link', { hasText: 'Alpha' }).click({ modifiers: ['Alt'] })
    await expect(portalTitle(page)).toHaveText('Alpha')
    await host.locator('.inline-link', { hasText: 'Beta' }).click({ modifiers: ['Alt'] })
    await expect(page.locator('.portal-view')).toContainText('beta child')
    await expect(portalTitle(page)).toHaveText('Beta')
  } finally {
    await ws.close()
  }
})

test('a link in a References entry opens its portal there', async () => {
  // Filed as not working; works on 2026-09-27, in "Mentioned in" and in a
  // property's "Appears as" group alike. This keeps it working.
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Alpha$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    const refs = page.locator('.references-section')
    await refs.locator('.inline-link', { hasText: 'Beta' }).first().click({ modifiers: ['Alt'] })
    await expect(refs.locator('.portal-view')).toContainText('beta child')
  } finally {
    await ws.close()
  }
})

test('a row hoisted from inside a portal opens through its one place, and Back returns', async () => {
  // A portal shows a link's target, so opening anything in it is a jump, as
  // the link's click is (docs/plans/library-out-of-paths.md, §1): through
  // the row's one place, Home › Alpha (Miguel's answer of 2026-10-08).
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const host = page.locator('.outline-item-row', { hasText: /^Host/ }).first()
    await host.locator('.inline-link', { hasText: 'Alpha' }).click({ modifiers: ['Alt'] })
    const child = page.locator('.portal-view .outline-item-row', { hasText: 'alpha child' }).first()
    await child.locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('alpha child')
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveText(['Home', 'Alpha'])
    await page.keyboard.press('Meta+BracketLeft')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(page.locator('.section-title', { hasText: 'Home' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a portal opens whole: no frame shows its box without its rows', async () => {
  // Filed 2026-10-22, with your recording: an empty box, its rows a frame
  // later, the rows below dropping twice. It grows once its rows are here.
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const host = page.locator('.outline-item-row', { hasText: /^Host/ }).first()
    await page.evaluate(() => {
      const w = window as unknown as { frames: Array<{ h: number; rows: boolean }>; sampling: boolean }
      w.frames = []
      w.sampling = true
      const tick = () => {
        const box = document.querySelector('.portal-view')
        const shown = box?.closest('.portal-view-body') ?? box
        w.frames.push({ h: shown?.getBoundingClientRect().height ?? 0, rows: box?.textContent?.includes('alpha child') ?? false })
        if (w.sampling) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await host.locator('.inline-link', { hasText: 'Alpha' }).click({ modifiers: ['Alt'] })
    await expect(page.locator('.portal-view')).toContainText('alpha child')
    await page.waitForTimeout(600)
    const frames = await page.evaluate(() => {
      const w = window as unknown as { frames: Array<{ h: number; rows: boolean }>; sampling: boolean }
      w.sampling = false
      return w.frames
    })
    const shown = frames.filter((f) => f.h > 0.5)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.filter((f) => !f.rows)).toEqual([])
    // It grew: more than one frame between nothing and its full height.
    const full = Math.max(...shown.map((f) => f.h))
    expect(shown.filter((f) => f.h < full - 0.5).length).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})
