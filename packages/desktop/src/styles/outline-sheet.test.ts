// A row at rest is drawn by `outline.css` in packages/look, which the
// instance's page takes too (backlog #2124), and everything else about a row
// by the app's own sheets. This holds what the split leaves open:
//
//   1. Wherever `outliner.css` is imported, `outline.css` is imported on the
//      line before. The bundler writes the sheets in the order the modules
//      run, so the first of these imports to run decides who wins between
//      two rules of equal weight, and it is not App.tsx's.
//   2. A quote's pill keeps its left padding when the row has tags: its rule
//      has the weight of the tagged row's, and wins by coming after it.
//   3. The day headings keep the titles' face, which `outline.css` gives
//      them: no rule after it sets the whole font again.
//   4. The declarations written in both places, because the page needs one
//      and not the other, are the same.

import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssRules, filesUnder, type CssRule } from '../../test-support/css-rule.js'

const SRC = resolve(import.meta.dirname, '..')
const APP = cssRules(import.meta.dirname)
const OUTLINE = cssRules(resolve(SRC, '../../look/src'), (f) => f === 'outline.css')

/** The rules of `file` whose selector list holds `selector`. */
const holding = (rules: CssRule[], file: string, selector: string) => rules.filter((r) => r.file === file && r.selector.split(', ').includes(selector))

const declarations = (rule: CssRule | undefined) =>
  (rule?.body ?? '')
    .split(';')
    .map((d) => d.split(/\s+/).join(' ').trim())
    .filter((d) => d !== '')

const QUOTE = '.outline-item-row.is-quote-block > .block-title-cell'

describe('a row at rest, drawn by the look’s outline.css', () => {
  it('outline.css is imported on the line before every import of outliner.css', () => {
    const imports = filesUnder(SRC)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .flatMap((f) => {
        const lines = readFileSync(f, 'utf8').split('\n')
        return lines.flatMap((line, i) => (/^import '.*\/outliner\.css'/.test(line) ? [{ file: relative(SRC, f), before: lines[i - 1] }] : []))
      })
    expect(imports.length).toBeGreaterThan(0)
    expect(imports.filter((i) => i.before !== "import '@aleph/look/outline.css'")).toEqual([])
  })

  it('a quote’s pill comes after a tagged row’s pill, whose padding it beats', () => {
    const at = (selector: string) => APP.findIndex((r) => r.file === 'outliner.css' && r.selector.split(', ').includes(selector))
    const tagged = at('.block-title-cell.has-inline-tags > .pill-row-slot > .pill-widget')
    expect(tagged).toBeGreaterThan(-1)
    expect(at(`${QUOTE} .pill-widget`)).toBeGreaterThan(tagged)
  })

  it('no rule for a day’s heading sets its whole font again', () => {
    expect(holding(OUTLINE, 'outline.css', '.day-heading-label').flatMap(declarations)).toContain('font-family: var(--font-title)')
    const again = APP.filter((r) => r.selector.includes('.day-heading-label')).filter((r) => declarations(r).some((d) => /^font(-family)?:/.test(d)))
    expect(again.map((r) => `${r.file}: ${r.selector}`)).toEqual([])
  })

  it('a tag’s chip and the other chips make the same declarations', () => {
    const chip = declarations(holding(APP, 'primitives.css', '.chip')[0])
    expect(chip.length).toBeGreaterThan(0)
    expect(holding(OUTLINE, 'outline.css', '.block-tag').map(declarations)).toContainEqual(chip)
  })

  it('a quote’s text and its pill make the same declarations', () => {
    const text = declarations(holding(OUTLINE, 'outline.css', `${QUOTE} .block-editor-input`)[0])
    expect(text.length).toBeGreaterThan(0)
    expect(declarations(holding(APP, 'outliner.css', `${QUOTE} .pill-widget`)[0])).toEqual(text)
  })
})
