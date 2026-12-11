// A formula in a sentence (FX5, docs/plans/fx5-formulas-in-a-sentence.md), in
// the packaged app.
//
// At rest (step 8, 2.20 and 2.25): the row's text holds `{=…}`, and its chip
// shows the value in its place, drawn by CSS, so the file and the editor keep
// the formula alone. A focus and a blur of the row write nothing. A number the
// formula reads, typed, changes the value with no reload. The value's digits
// stand on the line of the words beside them within 0.75 px, from the pixels,
// and an error's token is drawn in --danger, in both themes.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { elementInk, textInk, type Ink } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const NUMBER = 'f5000000-0000-4000-a000-000000000001'
const SENTENCE = 'f5000000-0000-4000-a000-000000000002'
const BROKEN = 'f5000000-0000-4000-a000-000000000003'
const PLAIN = 'f5000000-0000-4000-a000-000000000004'

/** Invented rows, as every fixture is: a number, a sentence reading it, a sentence dividing by zero, a plain line. */
const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** 1240
${drawer(NUMBER)}*** we have {=[[id:${NUMBER}][1240]]} left of 5000
${drawer(SENTENCE)}*** the share {=1/0} of 30
${drawer(BROKEN)}*** a plain line
${drawer(PLAIN)}`

const THEMES = ['light', 'dark'] as const

/** A row on the page, by its block. */
const row = (page: Page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
const editorOf = (page: Page, id: string) => row(page, id).locator('.block-editor-input')
const chipOf = (page: Page, id: string) => row(page, id).locator('.inline-formula').first()
/** What a chip draws in its place, its spaces plain. */
const drawn = (chip: Locator) => chip.evaluate((el) => (el.getAttribute('data-formula-value') ?? '').replace(/\s/gu, ' '))

async function withTree(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

const centre = (ink: Ink) => (ink.top + ink.bottom) / 2

test('at rest a sentence shows its formula’s value in place, and the file and the editor keep the formula', async () => {
  await withTree(async (page) => {
    const chip = chipOf(page, SENTENCE)
    await expect.poll(() => drawn(chip)).toBe('1 240')
    await expect(chip).toHaveAttribute('data-formula-state', 'value')
    // The value is drawn by CSS, in the chip's place: its own text hides and stays the formula's.
    const look = await chip.evaluate((el) => ({
      after: getComputedStyle(el, '::after').content,
      kids: [...el.children].map((c) => getComputedStyle(c).display),
      text: el.textContent,
    }))
    expect(look.after.replace(/\s/gu, ' ')).toBe('"1 240"')
    expect(look.kids).toEqual(['none', 'none', 'none'])
    expect(look.text).toBe('{=​1240​}')
    await expect(editorOf(page, SENTENCE)).toHaveText('we have {=​1240​} left of 5000')
  })
})

test('a focus and a blur of the row write nothing to the file', async () => {
  await withTree(async (page, ws) => {
    await expect.poll(() => drawn(chipOf(page, SENTENCE))).toBe('1 240')
    const before = workspaceText(ws.dir)
    // Into the words after the chip, then away.
    await editorOf(page, SENTENCE).click({ position: { x: 4, y: 8 } })
    await page.keyboard.press('End')
    await expect(editorOf(page, SENTENCE)).toBeFocused()
    await editorOf(page, PLAIN).click()
    await expect(editorOf(page, PLAIN)).toBeFocused()
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toBe(before)
    expect(before).toContain(`*** we have {=[[id:${NUMBER}][1240]]} left of 5000\n`)
  })
})

test('the number the formula reads, typed, changes the sentence’s value with no reload', async () => {
  await withTree(async (page) => {
    await expect.poll(() => drawn(chipOf(page, SENTENCE))).toBe('1 240')
    await editorOf(page, NUMBER).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('5')
    await expect.poll(() => drawn(chipOf(page, SENTENCE))).toBe('1 245')
  })
})

test('the value’s digits stand on the words’ line within 0.75 px, and an error’s token is drawn in --danger, in both themes', async () => {
  await withTree(async (page) => {
    await expect.poll(() => drawn(chipOf(page, SENTENCE))).toBe('1 240')
    await expect.poll(() => drawn(chipOf(page, BROKEN))).toBe('#DIV/0!')
    await expect(chipOf(page, BROKEN)).toHaveAttribute('data-formula-state', 'error')
    for (const theme of THEMES) {
      await setTheme(page, theme)
      // The dotted line under the value is no glyph: left out while the digits' ink is read.
      await page.evaluate(() => {
        const style = document.createElement('style')
        style.dataset['probe'] = ''
        style.textContent = '.inline-formula::after { text-decoration-line: none !important }'
        document.head.appendChild(style)
      })
      const value = await elementInk(page, chipOf(page, SENTENCE), 0)
      const words = await textInk(page, editorOf(page, SENTENCE), '5000')
      await page.evaluate(() => document.querySelector('style[data-probe]')?.remove())
      const dy = centre(value) - centre(words)
      console.log(`the value against the words’ digits, ${theme}: ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
      // The token's colour is the theme's --danger, compared resolved.
      const colours = await chipOf(page, BROKEN).evaluate((el) => {
        const probe = document.createElement('span')
        probe.style.color = 'var(--danger)'
        el.parentElement?.appendChild(probe)
        const danger = getComputedStyle(probe).color
        probe.remove()
        return { token: getComputedStyle(el, '::after').color, danger }
      })
      expect(colours.token, theme).toBe(colours.danger)
    }
  })
})
