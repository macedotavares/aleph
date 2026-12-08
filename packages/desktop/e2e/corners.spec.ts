// Every corner follows the squircle (docs/plans/frontend-pass.md, part 3;
// design-system D137), on the glass and under it, in both themes, read from
// the pixels. A corner of radius r cuts its diagonal at r × (1 − 2^−¼) when it
// is a squircle and at r × (1 − 1/√2) when it is round. At 1.84 times a round
// corner's radius a squircle cuts the same place, so the corners keep the
// size they had, and the two shapes are told apart by more than the 0.75px
// each reading holds to. A field, a button, a chip, a menu and the Cmd+F
// modal are squircles; a switch, a clear button's wash and a toast stay round.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { cornerCut } from './ink.js'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { present } from '@aleph/shared'

const THEMES = ['light', 'dark'] as const
const SQUIRCLE = 1 - 2 ** -0.25
const ROUND = 1 - Math.SQRT1_2
/** How `corner-shape: squircle` and `round` compute. */
const SHAPE = { squircle: 'superellipse(2)', round: 'superellipse(1)' }

async function setTheme(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
  await page.waitForTimeout(450)
}

/** Whether `el`'s corner shape computes to `shape`, and the radius it draws: its own, held to half the shorter side. */
async function drawn(el: Locator): Promise<{ shape: string; radius: number }> {
  return el.evaluate((node) => {
    const s = getComputedStyle(node)
    const b = node.getBoundingClientRect()
    return { shape: s.getPropertyValue('corner-shape'), radius: Math.min(parseFloat(s.borderTopLeftRadius), Math.min(b.width, b.height) / 2) }
  })
}

async function expectCorner(page: Page, label: string, el: Locator, kind: 'squircle' | 'round', theme: string): Promise<void> {
  await expect(el.first()).toBeVisible()
  const target = el.first()
  const { shape, radius } = await drawn(target)
  expect(shape, `${label}, ${theme}: its corner-shape`).toBe(SHAPE[kind])
  // The shape is what is read: a drop shadow's smooth fall-off round it would blur the edge.
  await target.evaluate((node) => { node.style.boxShadow = 'none' })
  await page.waitForTimeout(100)
  const box = present(await target.boundingBox())
  const cut = await cornerCut(page, box)
  const expected = radius * (kind === 'squircle' ? SQUIRCLE : ROUND)
  console.log(`${label}, ${theme}: ${kind} r ${radius.toFixed(1)}, cut ${cut.toFixed(2)}, expected ${expected.toFixed(2)}`)
  expect(Number.isNaN(cut), `${label}, ${theme}: the corner has contrast with its ground`).toBe(false)
  expect(Math.abs(cut - expected), `${label}, ${theme}: the corner's cut ${cut.toFixed(2)}px against ${expected.toFixed(2)}px for a ${kind} of ${radius.toFixed(1)}px`).toBeLessThanOrEqual(0.75)
}

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

test('a field, a button, a chip, a menu and the Cmd+F modal are squircles; a switch and a clear wash stay round', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    // A chip, in the Library.
    await gotoSection(page, 'Library')
    await expect(page.locator('.block-tag').first()).toBeVisible()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.mouse.move(1, 1)
      await expectCorner(page, 'a tag chip', page.locator('.block-tag').first(), 'squircle', theme)
    }

    // A row's menu.
    // Right-clicked on the row's empty stretch, so the menu's corner opens over a plain ground.
    const rowBox = present(await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Write the thing' }) }).first().boundingBox())
    await page.mouse.click(rowBox.x + rowBox.width * 0.55, rowBox.y + rowBox.height / 2, { button: 'right' })
    const menu = page.locator('.block-context-menu')
    await expect(menu).toBeVisible()
    await page.waitForTimeout(500)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await expectCorner(page, 'a row menu', menu, 'squircle', theme)
    }
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    // The Cmd+F modal.
    await page.keyboard.press('ControlOrMeta+f')
    const modal = page.locator('.global-search-modal')
    await expect(modal).toBeVisible()
    await page.waitForTimeout(500)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await expectCorner(page, 'the Cmd+F modal', modal, 'squircle', theme)
    }
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)

    // Settings: a field, a button and a switch; and a clear button's wash.
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Workspace' }).click()
    const name = page.locator('.settings-workspace-name')
    await name.waitFor()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.mouse.move(1, 1)
      await expectCorner(page, 'a 28px field', name, 'squircle', theme)
      await expectCorner(page, 'a button', page.locator('.settings-workspace-emoji'), 'squircle', theme)
    }
    // A clear button (`RemoveButton`: a round, small ghost Button) on a plain ground, under a red wash:
    // the wash's shape is the button's.
    await page.evaluate(() => {
      const el = document.createElement('button')
      el.className = 'btn btn--ghost btn--small btn--icon btn--round remove-button'
      el.id = 'corners-probe-clear'
      el.style.cssText = 'position:fixed;left:900px;top:700px;z-index:9999;background:rgb(220,40,40)'
      document.body.appendChild(el)
    })
    const clear = page.locator('#corners-probe-clear')
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await expectCorner(page, 'a clear button\'s wash', clear, 'round', theme)
    }
    await clear.evaluate((el) => { el.remove() })
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    const toggle = page.locator('.settings-pane .switch').first()
    await toggle.waitFor()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.mouse.move(1, 1)
      await expectCorner(page, 'a switch', toggle, 'round', theme)
    }
    await page.keyboard.press('ControlOrMeta+,')
    await page.waitForTimeout(300)

  } finally {
    await ws.close()
  }
})

test('a toast stays round', async () => {
  // From a file changed outside Aleph (live-reload.spec.ts's recipe).
  const ws = await launchWith(`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** First row\n${drawer('co000000-0000-4000-a000-000000000002')}*** Second row\n${drawer('co000000-0000-4000-a000-000000000003')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.block-editor-input', { hasText: 'Second row' })).toBeVisible()
    const file = join(ws.dir, 'home.org')
    writeFileSync(file, readFileSync(file, 'utf8').replace('* Second row\n', '* Written by Claude\n* Second row\n'))
    const toast = page.locator('.toast').first()
    await expect(toast).toBeVisible({ timeout: 8000 })
    await page.waitForTimeout(500)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await expectCorner(page, 'a toast', toast, 'round', theme)
    }
  } finally {
    await ws.close()
  }
})

// A layer drawn by ::before or ::after is a squircle too (2026-11-22): a tag
// chip's fill on hover is a `::before`, and it stayed round while the chip at
// rest was a squircle, so its corners changed under the pointer.
test('a ::before layer is a squircle: a tag chip keeps its corners on hover, and a segmented control is a squircle', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    const layer = await page.evaluate(() => {
      const style = document.createElement('style')
      style.textContent = '#corners-probe-layer::before { content: ""; position: absolute; inset: 0; border-radius: 10px; }'
      document.head.appendChild(style)
      const el = document.createElement('div')
      el.id = 'corners-probe-layer'
      el.style.cssText = 'position:fixed;width:40px;height:40px'
      document.body.appendChild(el)
      const shape = getComputedStyle(el, '::before').getPropertyValue('corner-shape')
      el.remove()
      style.remove()
      return shape
    })
    expect(layer, 'a ::before with a radius').toBe(SHAPE.squircle)

    await gotoSection(page, 'Library')
    const chip = page.locator('.block-tag:not(.block-tag--readonly)').first()
    await expect(chip).toBeVisible()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.mouse.move(1, 1)
      await expectCorner(page, 'a tag chip at rest', chip, 'squircle', theme)
      await chip.hover()
      await page.waitForTimeout(300)
      const fill = await chip.evaluate((node) => {
        const s = getComputedStyle(node, '::before')
        const b = node.getBoundingClientRect()
        return { shape: s.getPropertyValue('corner-shape'), left: parseFloat(s.left), radius: Math.min(parseFloat(s.borderTopLeftRadius), b.height / 2) }
      })
      expect(fill.shape, `a tag chip's hover fill, ${theme}: its corner-shape`).toBe(SHAPE.squircle)
      const box = present(await chip.boundingBox())
      const cut = await cornerCut(page, { x: box.x + fill.left, y: box.y })
      const expected = fill.radius * SQUIRCLE
      console.log(`a tag chip's hover fill, ${theme}: squircle r ${fill.radius.toFixed(1)}, cut ${cut.toFixed(2)}, expected ${expected.toFixed(2)}`)
      expect(Number.isNaN(cut), `a tag chip's hover fill, ${theme}: the corner has contrast with its ground`).toBe(false)
      expect(Math.abs(cut - expected), `a tag chip's hover fill, ${theme}: the corner's cut ${cut.toFixed(2)}px against ${expected.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
    }
    await page.mouse.move(1, 1)

    // A segmented control: its track and its sliding mark. Read from the
    // computed shape: the track's sunken fill sits too close to the pane's
    // ground for a pixel reading to hold.
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Sidebar' }).click()
    const track = page.locator('.settings-pane .segmented-control').first()
    await track.waitFor()
    expect((await drawn(track)).shape, 'a segmented control\'s track').toBe(SHAPE.squircle)
    expect((await drawn(track.locator('.segmented-mark'))).shape, 'a segmented control\'s mark').toBe(SHAPE.squircle)
    await page.keyboard.press('ControlOrMeta+,')
  } finally {
    await ws.close()
  }
})

test('a box that is round on purpose says so, and the rest read squircle', async () => {
  const ws = await launchWith(`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A row\n${drawer('co000000-0000-4000-a000-000000000001')}`)
  const { page } = ws
  try {
    const shapes = await page.evaluate(() => {
      const probe = (css: string) => {
        const el = document.createElement('div')
        el.style.cssText = `position:fixed;width:40px;height:40px;${css}`
        document.body.appendChild(el)
        const s = getComputedStyle(el).getPropertyValue('corner-shape')
        el.remove()
        return s
      }
      return { plain: probe('border-radius: var(--radius-md)'), round: probe('border-radius: 50%; corner-shape: round') }
    })
    expect(shapes.plain).toBe(SHAPE.squircle)
    expect(shapes.round).toBe(SHAPE.round)
    // The four tokens, resolved.
    const radii = await page.evaluate(() => ['xs', 'sm', 'md', 'lg'].map((t) => {
      const el = document.createElement('div')
      el.style.cssText = `position:fixed;border-radius:var(--radius-${t})`
      document.body.appendChild(el)
      const r = getComputedStyle(el).borderTopLeftRadius
      el.remove()
      return r
    }))
    expect(radii).toEqual(['7px', '11px', '18px', '26px'])
  } finally {
    await ws.close()
  }
})
