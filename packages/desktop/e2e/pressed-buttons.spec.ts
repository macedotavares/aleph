// One pressed look for every toggle (design-system D146, backlog #73): a
// toggle that is on wears `--pressed-wash` behind the accent's ink, and a step
// stronger with `--accent-hover` ink under the pointer. Held from the pixels,
// in both themes, for the six toggles: Bold in the formatting toolbar, the
// sidebar's Settings, the shortcut recorder, the References count, and the
// page title's View button (on a hoisted page and on a section's title). The
// wash reads at 0.07 OKLab or more from its ground, and each glyph's ink sits
// within 0.75px of its box's centre.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import { colourDistance, elementInk, inkIn, mainColour, textInk, type Ink } from './ink.js'
import { rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const id = (n: number) => `pb000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
const SHARED = id(5)

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Errands
${drawer(id(1))}**** Post a parcel
${drawer(id(2))}**** Buy stamps
${drawer(id(3))}**** Call the plumber
${drawer(id(4))}*** Shared idea
${drawer(SHARED)}*** Another page
${drawer(id(6))}**** [[id:${SHARED}][Shared idea]]
*** Plain words to make bold
${drawer(id(7))}`

type Theme = 'light' | 'dark'
const THEMES: readonly Theme[] = ['light', 'dark']
const MIN_DISTANCE = 0.07
const MAX_OFFSET = 0.75

async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

/** A token's resolved value, as the page would paint it: compared as resolved, never by getPropertyValue. */
async function resolved(page: Page, token: string, property: 'backgroundColor' | 'color'): Promise<string> {
  return page.evaluate(
    ([t, prop]) => {
      const probe = document.createElement('div')
      probe.style[prop] = `var(${t})`
      document.body.appendChild(probe)
      const value = getComputedStyle(probe)[prop]
      probe.remove()
      return value
    },
    [token, property] as const,
  )
}

const computed = (el: Locator, property: 'backgroundColor' | 'color') => el.evaluate((node, prop) => getComputedStyle(node)[prop], property)

interface Toggle {
  name: string
  /** The toggle's element. */
  el: Locator
  /** The glyph's ink, read from the pixels. */
  glyph: () => Promise<Ink>
  on: () => Promise<void>
  off: () => Promise<void>
  /** Where the pointer rests off the button: (5, 5) unless it keeps the toggle's ground in view. */
  rest?: () => Promise<void>
  /** A word's first letter sits at the box's left: only its level is judged, not its place across. */
  levelOnly?: boolean
}

async function rest(page: Page): Promise<void> {
  await page.mouse.move(5, 5)
}

async function inset(el: Locator, by = 3) {
  const b = present(await el.boundingBox())
  return { x: b.x + by, y: b.y + by, width: b.width - 2 * by, height: b.height - 2 * by }
}

/** The numbers the item reports: the distance of each wash from its ground, and each glyph's offset from its box's centre. */
const logged: string[] = []

async function measure(page: Page, theme: Theme, t: Toggle): Promise<void> {
  const label = `${t.name} (${theme})`
  const wash = await resolved(page, '--pressed-wash', 'backgroundColor')
  const washHover = await resolved(page, '--pressed-wash-hover', 'backgroundColor')
  const accent = await resolved(page, '--accent', 'color')
  const accentHover = await resolved(page, '--accent-hover', 'color')

  const toRest = t.rest ?? (() => rest(page))
  await toRest()
  await page.waitForTimeout(300)
  const ground = await mainColour(page, await inset(t.el))

  await t.on()
  await toRest()
  await page.waitForTimeout(300)
  expect(await computed(t.el, 'backgroundColor'), `${label}: the wash`).toBe(wash)
  expect(await computed(t.el, 'color'), `${label}: the ink`).toBe(accent)

  const pressed = await mainColour(page, await inset(t.el))
  const distance = colourDistance(ground, pressed)
  logged.push(`${label}: wash ${distance.toFixed(3)} OKLab from its ground`)
  expect(distance, `${label}: the wash against its ground`).toBeGreaterThanOrEqual(MIN_DISTANCE)

  const box = present(await t.el.boundingBox())
  const ink = await t.glyph()
  const dx = (ink.left + ink.right) / 2 - (box.x + box.width / 2)
  const dy = (ink.top + ink.bottom) / 2 - (box.y + box.height / 2)
  logged.push(`${label}: glyph centre ${dx.toFixed(2)}, ${dy.toFixed(2)} px from its box's`)
  if (t.levelOnly !== true) expect(Math.abs(dx), `${label}: glyph level, across`).toBeLessThanOrEqual(MAX_OFFSET)
  expect(Math.abs(dy), `${label}: glyph level, down`).toBeLessThanOrEqual(MAX_OFFSET)

  await t.el.hover()
  await page.waitForTimeout(300)
  expect(await computed(t.el, 'backgroundColor'), `${label}: the hover wash`).toBe(washHover)
  expect(await computed(t.el, 'color'), `${label}: the hover ink`).toBe(accentHover)

  await toRest()
  await t.off()
  await toRest()
  await page.waitForTimeout(300)
  expect(await computed(t.el, 'backgroundColor'), `${label}: off`).not.toBe(wash)
}

/** The Notebook's root: Home opens on the page last walked to, so press up until no page title is left. */
async function toNotebook(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  for (let i = 0; i < 5 && (await page.locator('.app-main:not(.app-main--side) .hoist-title').count()) > 0; i++) {
    await page.keyboard.press('Meta+Shift+.')
    await page.waitForTimeout(300)
  }
}

async function textBoxOf(el: Locator, text: string) {
  return el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      const r = range.getBoundingClientRect()
      return { left: r.left + 1, right: r.right - 1, y: r.top + r.height / 2 }
    }
    throw new Error(`no "${word}"`)
  }, text)
}

test.describe('the pressed look', () => {
  test.afterAll(() => {
    for (const line of logged) console.log(line)
  })

  test('Bold in the formatting toolbar, and the sidebar Settings, in both themes', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await toNotebook(page)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const row = page.locator('.block-editor-input', { hasText: /^Plain words to make bold$/ }).first()
        await row.click()
        const toolbar = page.locator('.floating-toolbar[aria-label="Format"]')
        const bold = toolbar.locator('[data-action="text.bold"]')
        const reselect = async () => {
          await row.click()
          const a = await textBoxOf(row, 'Plain')
          const b = await textBoxOf(row, 'bold')
          await page.mouse.move(a.left, a.y)
          await page.mouse.down()
          await page.mouse.move(b.right, b.y, { steps: 6 })
          await page.mouse.up()
          await expect(toolbar).toBeVisible()
        }
        await reselect()
        await measure(page, theme, {
          name: 'Bold',
          el: bold,
          glyph: async () => {
            const svg = present(await bold.locator('svg').boundingBox())
            return present(await inkIn(page, { x: svg.x - 1, y: svg.y - 1, width: svg.width + 2, height: svg.height + 2 }))
          },
          on: async () => {
            await bold.click()
          },
          off: async () => {
            await bold.click()
          },
        })
        await page.keyboard.press('Escape')
        await page.mouse.click(5, 300)
      }

      for (const theme of THEMES) {
        // The pane applies the saved theme as it opens, so the theme under test is chosen in the pane, as a person does.
        await page.locator('.sidebar-settings').click()
        await expect(page.locator('.settings-pane')).toBeVisible()
        await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
        await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark' }).click()
        await page.waitForTimeout(900)
        await page.locator('.sidebar-settings').click()
        await expect(page.locator('.settings-pane')).toHaveCount(0)
        await page.waitForTimeout(500)
        const settings = page.locator('.sidebar-settings')
        await measure(page, theme, {
          name: 'Settings',
          el: settings,
          glyph: async () => {
            const svg = present(await settings.locator('svg').boundingBox())
            return present(await inkIn(page, { x: svg.x - 1, y: svg.y - 1, width: svg.width + 2, height: svg.height + 2 }))
          },
          on: async () => {
            await settings.click()
            await expect(page.locator('.settings-pane')).toBeVisible()
          },
          off: async () => {
            await settings.click()
            await expect(page.locator('.settings-pane')).toHaveCount(0)
          },
        })
      }
    } finally {
      await ws.close()
    }
  })

  test('the shortcut recorder, in both themes', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await page.keyboard.press('ControlOrMeta+,')
      await expect(page.locator('.settings-pane')).toBeVisible()
      await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
      const keys = page.getByLabel('Bold keys')
      await keys.scrollIntoViewIfNeeded()
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await measure(page, theme, {
          name: 'Shortcut recorder',
          el: keys,
          glyph: () => textInk(page, keys, 'T'),
          levelOnly: true,
          on: async () => {
            await keys.click()
            await expect(keys).toHaveText('Type the keys…')
          },
          off: async () => {
            await keys.click()
            await expect(keys).not.toHaveText('Type the keys…')
          },
        })
      }
    } finally {
      await ws.close()
    }
  })

  test('the References count, in both themes, keeps its box', async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await toNotebook(page)
      const row = rowWithText(page, 'Shared idea').first()
      const count = row.locator('.block-reference-count')
      await expect(count).toHaveText('1')
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const before = present(await count.boundingBox())
        // The row's own hover lifts the count to full strength: the wash is judged there, on the row's hover ground.
        const restOnRow = async () => {
          const r = present(await row.boundingBox())
          await page.mouse.move(r.x + 120, r.y + r.height / 2)
        }
        await measure(page, theme, {
          name: 'References count',
          el: count,
          glyph: () => textInk(page, count, '1'),
          on: async () => {
            await count.click()
            await expect(count).toHaveClass(/is-active/)
          },
          off: async () => {
            await count.click()
            await expect(count).not.toHaveClass(/is-active/)
          },
          rest: restOnRow,
        })
        // The row unhovered, the count at its resting strength (opacity .55): logged for the record.
        await rest(page)
        await page.waitForTimeout(300)
        const groundAtRest = await mainColour(page, await inset(count))
        await count.click()
        await expect(count).toHaveClass(/is-active/)
        await rest(page)
        await page.waitForTimeout(300)
        logged.push(
          `References count (${theme}), row unhovered: wash ${colourDistance(groundAtRest, await mainColour(page, await inset(count))).toFixed(3)} OKLab from its ground`,
        )
        const after = present(await count.boundingBox())
        for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(after[k] - before[k]), `box ${k}`).toBeLessThanOrEqual(0.01)
        await count.click()
        await expect(count).not.toHaveClass(/is-active/)
      }
    } finally {
      await ws.close()
    }
  })

  test("the page title's View button, on a hoisted page and on a section title, in both themes", async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await toNotebook(page)
      const cases: Array<{ name: string; wrapper: string; title: string; path?: string; prepare: () => Promise<void> }> = [
        {
          name: 'View button on a section title',
          wrapper: '.app-main:not(.app-main--side) .section-title-wrapper',
          title: '.section-title',
          prepare: async () => {
            await toNotebook(page)
          },
        },
        {
          name: 'View button on a hoisted page',
          wrapper: '.app-main:not(.app-main--side) .hoist-title-wrapper',
          title: '.hoist-title',
          path: '.app-main:not(.app-main--side) .sticky-trail .crumb .icon',
          prepare: async () => {
            await toNotebook(page)
            await rowWithText(page, 'Errands').locator('.outline-item-bullet').first().dblclick()
            await expect(page.locator('.hoist-title')).toHaveText(['Errands'])
          },
        },
      ]
      for (const c of cases) {
        await c.prepare()
        for (const theme of THEMES) {
          await setTheme(page, theme)
          const wrapper = page.locator(c.wrapper)
          const button = wrapper.locator('.page-view-button')
          await wrapper.hover()
          await measure(page, theme, {
            name: c.name,
            el: button,
            glyph: async () => {
              const svg = present(await button.locator('svg').boundingBox())
              return present(await inkIn(page, { x: svg.x - 1, y: svg.y - 1, width: svg.width + 2, height: svg.height + 2 }))
            },
            on: async () => {
              await wrapper.hover()
              await button.click()
              await expect(page.locator('.page-view-options .view-panel')).toBeVisible()
            },
            off: async () => {
              await page.keyboard.press('Escape')
              await expect(page.locator('.page-view-options .view-panel')).toHaveCount(0)
            },
            rest: async () => {
              await wrapper.hover()
            },
          })
          // The button's box centre against what it stands level with: the
          // glyph on the path's line over a page's title, and the title's
          // first capital where no line is above it (a section root).
          await wrapper.hover()
          await button.click()
          await expect(page.locator('.page-view-options .view-panel')).toBeVisible()
          let mark: Ink
          if (c.path === undefined) {
            const title = wrapper.locator(c.title).first()
            const text = (await title.innerText()).trim()
            mark = await textInk(page, title, text.slice(0, 1))
          } else {
            mark = await elementInk(page, page.locator(c.path), 1)
          }
          const box = present(await button.boundingBox())
          const offset = box.y + box.height / 2 - (mark.top + mark.bottom) / 2
          logged.push(
            `${c.name} (${theme}): button centre ${offset.toFixed(2)} px from ${c.path === undefined ? "the title's first capital" : "the path's glyph"}`,
          )
          expect(Math.abs(offset), `${c.name} (${theme}): level`).toBeLessThanOrEqual(MAX_OFFSET)
          await page.keyboard.press('Escape')
          await expect(page.locator('.page-view-options .view-panel')).toHaveCount(0)
        }
      }
    } finally {
      await ws.close()
    }
  })
})
