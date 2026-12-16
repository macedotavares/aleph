// A link to a row whose text holds a formula in its sentence shows the
// formula's value, as the row itself does at rest (backlog #1641,
// `lib/shown-text.ts`), in the packaged app: a pill in a row's text, a row that
// is one link, the link picker's rows, a search's results, the crumbs, the
// tab's title and the Graph's labels. A value that changes changes there with
// no reload; an error shows its token. The file keeps each link's label as
// the row's text with its formula, through a link made from the picker and a
// rename of the row. The pill's words stand on the line of the words beside
// it within 0.75 px, from the pixels, in both themes.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { elementInk, textInk, type Ink } from './ink.js'
import { graphScene, waitForGraph } from './graph.js'
import { drawer } from '../test-support/org-headings.js'

const NUMBER = 'f5100000-0000-4000-a000-000000000001'
const SENTENCE = 'f5100000-0000-4000-a000-000000000002'
const BROKEN = 'f5100000-0000-4000-a000-000000000003'
const LINKER = 'f5100000-0000-4000-a000-000000000004'
const SOLE = 'f5100000-0000-4000-a000-000000000005'
const UNDER = 'f5100000-0000-4000-a000-000000000006'
const BLANK = 'f5100000-0000-4000-a000-000000000007'

const LABEL = 'we have {=Left*2} left of 5000'
const FORMULA = ':KIND: formula\n'

/** Invented rows: a formula row, a sentence reading it with a row under it, a sentence dividing by zero, a row linking both, a row to type in. */
const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Left =620
${drawer(NUMBER, FORMULA)}*** we have {=[[id:${NUMBER}][Left]]*2} left of 5000
${drawer(SENTENCE)}**** a row under it
${drawer(UNDER)}*** the share {=1/0} of 30
${drawer(BROKEN)}*** see [[id:${SENTENCE}][${LABEL}]] and [[id:${BROKEN}][the share {=1/0} of 30]] here
${drawer(LINKER)}*** a place to type
${drawer(BLANK)}`

/** The same with a row that is one link to the sentence, which makes the sentence's rows two places of one node. */
const WITH_SOLE = `${TREE}*** [[id:${SENTENCE}][${LABEL}]]
${drawer(SOLE)}`

const THEMES = ['light', 'dark'] as const

const row = (page: Page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
const editorOf = (page: Page, id: string) => row(page, id).locator('.block-editor-input')
const pillIn = (within: Locator, to: string) => within.locator(`.inline-link[data-link-id="${to}"]`).first()
/** What a pill draws in its label's place, its spaces plain; empty while it draws its label. */
const shownOf = (pill: Locator) => pill.evaluate((el) => (el.getAttribute('data-shown') ?? '').replace(/\s/gu, ' '))
const plain = (text: string | null) => (text ?? '').replace(/\s/gu, ' ')
const centre = (ink: Ink) => (ink.top + ink.bottom) / 2

async function withTree(fn: (page: Page, ws: Workspace) => Promise<void>, tree = TREE, checkChanges = true) {
  const ws = await launchWith(tree, { checkChanges })
  try {
    await gotoSection(ws.page, 'Notebook')
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** The formula row's number, typed again: `Left =620` becomes `Left =625`, its name unchanged. */
async function typeFive(page: Page): Promise<void> {
  await row(page, NUMBER).locator('.block-title-cell').click()
  await expect(editorOf(page, NUMBER)).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('5')
  await editorOf(page, BLANK).click()
}

test('a pill in a row shows the sentence with its value, drawn in the label’s place, and an error its token', async () => {
  await withTree(async (page, ws) => {
    const pill = pillIn(row(page, LINKER), SENTENCE)
    await expect.poll(() => shownOf(pill)).toBe('we have 1 240 left of 5000')
    await expect.poll(() => shownOf(pillIn(row(page, LINKER), BROKEN))).toBe('the share #DIV/0! of 30')
    const look = await pill.evaluate((el) => ({
      after: getComputedStyle(el, '::after').content,
      label: getComputedStyle(el.querySelector('.inline-link-label') ?? el).display,
      text: el.textContent,
    }))
    expect(plain(look.after)).toBe('"we have 1 240 left of 5000"')
    expect(look.label).toBe('none')
    expect(look.text).toBe(LABEL)
    // Nothing of it reaches the file.
    const text = workspaceText(ws.dir)
    expect(text).toContain(`*** see [[id:${SENTENCE}][${LABEL}]] and`)
    expect(text).not.toContain('1240')
  })
})

test('the number the formula reads, typed, changes the link’s value with no reload, and the file keeps the label', async () => {
  await withTree(
    async (page, ws) => {
      await expect.poll(() => shownOf(pillIn(row(page, LINKER), SENTENCE))).toBe('we have 1 240 left of 5000')
      await typeFive(page)
      await expect.poll(() => shownOf(pillIn(row(page, LINKER), SENTENCE))).toBe('we have 1 250 left of 5000')
      await expect.poll(() => workspaceText(ws.dir)).toContain('*** Left =625')
      const text = workspaceText(ws.dir)
      expect(text).toContain(`*** see [[id:${SENTENCE}][${LABEL}]] and`)
      expect(text).not.toContain('1250')
      // The window's own check is off here: a value worked out again reads no list (FX5 2.15), so the Home list's facts
      // keep the value they were read with, which the check calls a miss whenever the sentence's text stays the same.
    },
    TREE,
    false,
  )
})

test('a row that is one link to the sentence shows its value, and follows it', async () => {
  await withTree(async (page) => {
    const sole = pillIn(row(page, SOLE), SENTENCE)
    await expect.poll(() => shownOf(sole)).toBe('we have 1 240 left of 5000')
    await typeFive(page)
    await expect.poll(() => shownOf(sole)).toBe('we have 1 250 left of 5000')
  }, WITH_SOLE)
})

test('a rename of the sentence relabels its links with its text and formula, never the value', async () => {
  await withTree(async (page, ws) => {
    await expect.poll(() => shownOf(pillIn(row(page, LINKER), SENTENCE))).toBe('we have 1 240 left of 5000')
    await editorOf(page, SENTENCE).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' today')
    await editorOf(page, BLANK).click()
    await expect.poll(() => shownOf(pillIn(row(page, LINKER), SENTENCE)), { timeout: 10_000 }).toBe('we have 1 240 left of 5000 today')
    await expect.poll(() => workspaceText(ws.dir), { timeout: 10_000 }).toContain(`*** see [[id:${SENTENCE}][${LABEL} today]] and`)
    expect(workspaceText(ws.dir)).not.toContain('1240')
  })
})

test('the link picker lists the sentence with its value, and the link it makes keeps the formula in its label', async () => {
  await withTree(async (page, ws) => {
    await editorOf(page, BLANK).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @we have')
    const title = page.locator('.mention-autocomplete .suggestion-row-title', { hasText: 'left of 5000' }).first()
    await expect.poll(async () => plain(await title.textContent())).toBe('we have 1 240 left of 5000')
    await title.click()
    await expect.poll(() => shownOf(pillIn(row(page, BLANK), SENTENCE))).toBe('we have 1 240 left of 5000')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** a place to type [[id:${SENTENCE}][${LABEL}]]`)
  })
})

test('a search’s result, a tab’s title and the crumbs name the sentence by its value', async () => {
  await withTree(async (page) => {
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('left of 5000')
    const result = page.locator('.global-search-item .suggestion-row-title', { hasText: 'left of 5000' }).first()
    await expect.poll(async () => plain(await result.textContent())).toBe('we have 1 240 left of 5000')
    await page.keyboard.press('Escape')
    // The sentence in a tab of its own: the tab names it.
    await editorOf(page, SENTENCE).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    const tab = page.locator('.titlebar-tab-title', { hasText: 'left of 5000' }).first()
    await expect.poll(async () => plain(await tab.textContent())).toBe('we have 1 240 left of 5000')
    // The row under it: the trail names the sentence.
    const under = page.locator(`.app-main .outline-item-row[data-row-block-id="${UNDER}"] .outline-item-bullet`).first()
    if (!(await under.isVisible())) await row(page, SENTENCE).locator('.outline-item-bullet').first().dblclick()
    await under.dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText('a row under it')
    const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'left of 5000' }).first()
    await expect.poll(async () => plain(await crumb.textContent())).toBe('we have 1 240 left of 5000')
  })
})

test('the Graph labels the sentence by its value', async () => {
  await withTree(async (page) => {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await expect
      .poll(
        async () => {
          const scene = await graphScene(page)
          const node = scene.nodes.find((n) => n.id === SENTENCE)
          return plain(node?.label.lines.join(' ') ?? '')
        },
        { timeout: 15_000 },
      )
      .toBe('we have 1 240 left of 5000')
  })
})

test('a pill’s words stand on the line of the words beside it within 0.75 px, in both themes', async () => {
  await withTree(async (page) => {
    const pill = pillIn(row(page, LINKER), SENTENCE)
    await expect.poll(() => shownOf(pill)).toBe('we have 1 240 left of 5000')
    for (const theme of THEMES) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(500)
      // The link's hairline is no glyph: left out while the words' ink is read.
      await page.evaluate(() => {
        const style = document.createElement('style')
        style.dataset['probe'] = ''
        style.textContent = '.inline-link { border-bottom-color: transparent !important }'
        document.head.appendChild(style)
      })
      const value = await elementInk(page, pill, 0)
      const words = await textInk(page, editorOf(page, LINKER), 'here')
      await page.evaluate(() => document.querySelector('style[data-probe]')?.remove())
      const dy = centre(value) - centre(words)
      console.log(`the pill’s words against the row’s, ${theme}: ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
  })
})
