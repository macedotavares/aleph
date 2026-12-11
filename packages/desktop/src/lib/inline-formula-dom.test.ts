// A formula in a sentence's chip in a row's editor (FX5 step 8,
// docs/plans/fx5-formulas-in-a-sentence.md 2.20 and 2.25): the text draws as
// a chip holding the formula and reads back byte for byte, the chip counts as
// its whole text for the caret, and its value is painted on it, never in it.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_WORKSPACE_SETTINGS, INLINE_FORMULA_MEASURED, inlineCellKey, present, type WorkspaceSettings } from '@aleph/shared'
import { getCursorOffset, renderEditorHtml, serializeEditorDOM, setCursorAt, setEditorContent } from './editor-dom.js'
import { contentToVisibleText } from './render-links.js'
import { chipKey, paintChip, readFormulaChip } from './inline-formula-dom.js'
import { loadWorkspaceSettings } from './workspace-settings.js'

const ZWSP = '​'
const LEFT = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'

/** A workspace whose numbers are `numbers`, as the window reads it at its boot. */
function workspace(numbers: WorkspaceSettings['numbers']): void {
  const kept: WorkspaceSettings = { ...DEFAULT_WORKSPACE_SETTINGS, numbers }
  vi.stubGlobal('aleph', {
    workspaceSettingsSync: () => kept,
    setWorkspaceSettings: () => Promise.resolve(null),
    onWorkspaceSettingsChanged: () => () => {},
  })
  loadWorkspaceSettings()
}

afterEach(() => {
  vi.unstubAllGlobals()
  workspace(DEFAULT_WORKSPACE_SETTINGS.numbers)
  document.body.replaceChildren()
})

function editor(content: string): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  document.body.appendChild(el)
  setEditorContent(el, content)
  return el
}

const chipOf = (el: HTMLElement): HTMLElement => present(el.querySelector<HTMLElement>('.inline-formula'))

describe('a formula in a sentence, drawn and read back', () => {
  it('every heading section 1 measured, escaped, comes back byte for byte, from both draws', () => {
    for (const [, escaped] of INLINE_FORMULA_MEASURED) {
      const el = editor(escaped)
      expect(serializeEditorDOM(el), escaped).toBe(escaped)
      // The first paint's HTML is what the editor's own writes build. jsdom has no `contentEditable`:
      // a pill gets no attribute, and no space follows an atom at the end (`ensureTrailingTextNode`).
      const shape = (html: string) =>
        html
          .replaceAll(' contenteditable="false"', '')
          .replaceAll('&quot;', '"')
          .replace(new RegExp(`${ZWSP}$`, 'u'), '')
      expect(shape(renderEditorHtml(escaped)), escaped).toBe(shape(el.innerHTML))
    }
  })

  it('the editor’s text is contentToVisibleText’s, character for character, the chip counted whole', () => {
    for (const [, escaped] of INLINE_FORMULA_MEASURED) {
      const el = editor(escaped)
      // The editor's text, less the space that follows a trailing atom.
      const text = el.textContent.replace(new RegExp(`${ZWSP}$`, 'u'), '')
      expect(text, escaped).toBe(contentToVisibleText(escaped))
    }
    expect(contentToVisibleText(`we have {=[[id:${LEFT}][Left]]*2} left`)).toBe(`we have {=${ZWSP}Left*2} left`)
    expect(contentToVisibleText('a {=} b')).toBe(`a {=${ZWSP}} b`)
  })

  it('draws the chip closed, its body’s links as pills, at the edges a space for the caret', () => {
    const el = editor(`we have {=[[id:${LEFT}][Left]]} left`)
    const chip = chipOf(el)
    expect(chip.getAttribute('contenteditable')).toBe('false')
    expect(Array.from(chip.children, (c) => c.className)).toEqual(['formula-mark', 'formula-body', 'formula-mark'])
    const body = present(chip.querySelector('.formula-body'))
    expect(body.querySelector(`.inline-link[data-link-id="${LEFT}"]`)?.textContent).toBe('Left')
    expect(body.textContent).toBe(`${ZWSP}Left${ZWSP}`)
  })

  it('a body at a comma mark shows the workspace’s marks and is kept with a point', () => {
    workspace({ decimalMark: ',', separator: ';' })
    const stored = `we have {=SUM([[id:${LEFT}][Left]]; 1.5)} left`
    const el = editor(stored)
    expect(present(chipOf(el).querySelector('.formula-body')).textContent).toBe('SUM(Left; 1,5)')
    expect(serializeEditorDOM(el)).toBe(stored)
  })

  it('a formula row’s editor keeps its braces as text', () => {
    const cell = document.createElement('div')
    cell.className = 'block-title-cell is-formula'
    document.body.appendChild(cell)
    const el = document.createElement('div')
    cell.appendChild(el)
    setEditorContent(el, '="{=1}"')
    expect(el.querySelector('.inline-formula')).toBeNull()
    expect(renderEditorHtml('="{=1}"', { formulas: false })).not.toContain('inline-formula')
  })

  it('a chip whose marks broke, or whose text no longer scans, reads as text and its links', () => {
    const el = editor('a {=1+2} b')
    const chip = chipOf(el)
    present(chip.lastChild).textContent = ''
    expect(readFormulaChip(chip, [])).toBeNull()
    // The brace gone, the text stays text: no formula reads from it.
    expect(serializeEditorDOM(el)).toBe('a {=1+2 b')
    const open = editor('a {=1+2} b')
    present(chipOf(open).querySelector('.formula-body')).textContent = '"1'
    expect(readFormulaChip(chipOf(open), [])).toBeNull()
    expect(serializeEditorDOM(open)).toBe('a {="1} b')
  })

  it('a caret offset inside a closed chip lands beside it', () => {
    const el = editor('a {=1+2} b')
    setCursorAt(el, 4)
    expect(getCursorOffset(el)).toBe(2 + '{=1+2}'.length)
    setCursorAt(el, 2)
    expect(getCursorOffset(el)).toBe(2)
  })
})

describe('a chip’s paint', () => {
  it('names its cell by the row and the stored body', () => {
    const el = editor(`x {=[[id:${LEFT}][Left]]*2}`)
    expect(chipKey('row-1', chipOf(el))).toBe(inlineCellKey('row-1', `[[id:${LEFT}][Left]]*2`))
  })

  it('draws a value, a pending one, an error, and nothing for an empty result; the text it holds stays', () => {
    const el = editor('we have {=1200+40} left')
    const chip = chipOf(el)
    paintChip(chip, 'k', { value: { kind: 'number', value: 1240 } })
    // Thousands are grouped by a narrow space, as a formula row's value is.
    const spaced = (s: string | null | undefined) => s?.replace(/\s/gu, ' ')
    expect(chip.dataset).toMatchObject({ formulaKey: 'k', formulaState: 'value' })
    expect(spaced(chip.dataset['formulaValue'])).toBe('1 240')
    expect(spaced(chip.getAttribute('aria-label'))).toBe('1 240')
    paintChip(chip, 'k', { pending: true })
    expect(chip.dataset).toMatchObject({ formulaState: 'pending', formulaValue: '…' })
    expect(chip.getAttribute('aria-label')).toBe('Calculating…')
    paintChip(chip, 'k', { value: { kind: 'error', code: '#REF!', why: 'trashed' } })
    expect(chip.dataset).toMatchObject({ formulaState: 'error', formulaValue: '#REF!' })
    expect(chip.dataset['formulaWords']).not.toBe('')
    paintChip(chip, 'k', { value: { kind: 'empty' } })
    expect(chip.dataset['formulaState']).toBe('empty')
    expect(chip.hasAttribute('data-formula-value')).toBe(false)
    expect(chip.hasAttribute('aria-label')).toBe(false)
    // Unpainted or painted, the editor holds the formula alone.
    expect(serializeEditorDOM(el)).toBe('we have {=1200+40} left')
  })

  it('an unpainted chip shows its text', () => {
    const chip = chipOf(editor('a {=1+2} b'))
    expect(chip.hasAttribute('data-formula-value')).toBe(false)
    expect(chip.textContent).toBe('{=1+2}')
  })
})
