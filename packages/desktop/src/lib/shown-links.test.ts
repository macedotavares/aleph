// A pill to a row whose text holds a formula in its sentence (backlog #1641):
// it draws the row with the formula's value, and keeps its label as its text,
// so the editor writes the label as it was, the caret counts it once, and
// auto-rename reads the label it tracks. A pill inside a formula keeps its
// label as written there.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contentToPlainText, inlineCellKey, type KeptFormula, type SentenceText } from '@aleph/shared'

const sentences = vi.hoisted(() => vi.fn<(ids: string[]) => Promise<Record<string, SentenceText>>>())
vi.mock('./formula-ipc.js', () => ({ readSentences: sentences, readFormulaValues: vi.fn(() => Promise.resolve({})) }))

const { forgetFormulaValues, noteFormulaValues } = await import('./formula-values.js')
const { forgetShownText } = await import('./shown-text.js')
const { paintShownLinks } = await import('./shown-links.js')
const { getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } = await import('./editor-dom.js')

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })
const PRICE = 'f5000000-0000-4000-a000-0000000000b1'
const UNIT = 'f5000000-0000-4000-a000-0000000000b2'
const TEXT = `the price is {=[[id:${UNIT}][Unit]]*2} today`
const LABEL = contentToPlainText(TEXT)
const KEY = inlineCellKey(PRICE, `[[id:${UNIT}][Unit]]*2`)
const ROW = `see [[id:${PRICE}][${LABEL}]] now`

const subscribe = () => () => {}
const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

function editor(content: string): HTMLElement {
  const el = document.createElement('div')
  el.contentEditable = 'true'
  document.body.appendChild(el)
  setEditorContent(el, content)
  return el
}

const pillOf = (el: HTMLElement) => el.querySelector<HTMLElement>(`.inline-link[data-link-id="${PRICE}"]`)

describe('a pill showing its node', () => {
  beforeEach(() => {
    sentences.mockReset()
    sentences.mockResolvedValue({ [PRICE]: { text: TEXT, values: { [KEY]: num(24) } } })
  })
  afterEach(() => {
    forgetShownText()
    forgetFormulaValues()
    document.body.innerHTML = ''
  })

  it('draws the value in the label’s place and keeps the label as its text, which the editor writes as it was', async () => {
    const el = editor(ROW)
    paintShownLinks(el, subscribe)
    expect(pillOf(el)?.getAttribute('data-shown')).toBe('the price is … today')
    await turn()
    paintShownLinks(el, subscribe)
    const pill = pillOf(el)
    expect(pill?.getAttribute('data-shown')).toBe('the price is 24 today')
    expect(pill?.textContent).toBe(LABEL)
    expect(serializeEditorDOM(el)).toBe(ROW)
  })

  it('counts the pill once for the caret, its label hidden in a span of its own', async () => {
    const el = editor(ROW)
    await turn()
    paintShownLinks(el, subscribe)
    expect(pillOf(el)?.querySelector('.inline-link-label')?.textContent).toBe(LABEL)
    const after = 'see '.length + LABEL.length + ' n'.length
    el.focus()
    setCursorAt(el, after)
    expect(getCursorOffset(el)).toBe(after)
  })

  it('follows a new value, and gives the label back once it no longer names the node’s text', async () => {
    const el = editor(ROW)
    paintShownLinks(el, subscribe)
    await turn()
    noteFormulaValues({ [KEY]: num(30) })
    paintShownLinks(el, subscribe)
    expect(pillOf(el)?.getAttribute('data-shown')).toBe('the price is 30 today')
    const pill = pillOf(el)
    if (pill !== null) pill.textContent = 'a label of its own {=x}'
    paintShownLinks(el, subscribe)
    expect(pill?.hasAttribute('data-shown')).toBe(false)
    expect(pill?.querySelector('.inline-link-label')).toBeNull()
    expect(pill?.textContent).toBe('a label of its own {=x}')
  })

  it('leaves a pill with no formula in its label untouched, reading nothing', async () => {
    const el = editor(`see [[id:${PRICE}][a plain name]]`)
    paintShownLinks(el, subscribe)
    await turn()
    expect(sentences).not.toHaveBeenCalled()
    expect(pillOf(el)?.hasAttribute('data-shown')).toBe(false)
  })
})
