// What a surface naming a node shows for it (backlog #1641): a formula in the
// node's sentence as its value, read with the node's text in one call however
// many labels ask in a turn, heard from then on; a text with no `{=` returned
// as it is, with nothing read.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { contentToPlainText, inlineCellKey, type KeptFormula, type SentenceText } from '@aleph/shared'

const sentences = vi.hoisted(() => vi.fn<(ids: string[]) => Promise<Record<string, SentenceText>>>())
const values = vi.hoisted(() => vi.fn<(ids: string[]) => Promise<Record<string, KeptFormula>>>())
vi.mock('./formula-ipc.js', () => ({ readSentences: sentences, readFormulaValues: values }))

const { forgetFormulaValues, noteFormulaValues } = await import('./formula-values.js')
const { forgetShownText, shownText, subscribeShownText } = await import('./shown-text.js')

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })
const PRICE = 'f5000000-0000-4000-a000-0000000000a1'
const LEFT = 'f5000000-0000-4000-a000-0000000000a2'
const TEXT = `the price is {=[[id:${LEFT}][Left]]*2} today`
const LABEL = contentToPlainText(TEXT)
const KEY = inlineCellKey(PRICE, `[[id:${LEFT}][Left]]*2`)

/** A DataVersion's `subscribe`: the topics heard, and a way to notify one. */
function topics() {
  const heard = new Map<string, Set<() => void>>()
  const subscribe: Mock<(topic: string, cb: () => void) => () => void> = vi.fn((topic: string, cb: () => void) => {
    const set = heard.get(topic) ?? new Set()
    set.add(cb)
    heard.set(topic, set)
    return () => {
      set.delete(cb)
    }
  })
  const notify = (topic: string) => {
    for (const cb of heard.get(topic) ?? []) cb()
  }
  return { subscribe, notify }
}

const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('a node’s shown text', () => {
  beforeEach(() => {
    sentences.mockReset()
    values.mockReset()
    sentences.mockResolvedValue({ [PRICE]: { text: TEXT, values: { [KEY]: num(24) } } })
    values.mockResolvedValue({})
  })
  afterEach(() => {
    forgetShownText()
    forgetFormulaValues()
  })

  it('returns a text with no formula as it is, reading and hearing nothing', async () => {
    const { subscribe } = topics()
    expect(shownText(PRICE, 'a plain name', subscribe)).toBe('a plain name')
    await turn()
    expect(sentences).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('shows a label’s formula as … while its node is read, then as its value, and the store hears it', async () => {
    const { subscribe } = topics()
    const heard = vi.fn()
    const off = subscribeShownText(heard)
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is … today')
    await turn()
    expect(sentences).toHaveBeenCalledWith([PRICE])
    expect(heard).toHaveBeenCalled()
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is 24 today')
    off()
  })

  it('reads a thousand labels’ nodes in one call', async () => {
    const { subscribe } = topics()
    const ids = Array.from({ length: 1000 }, (_, i) => `f5000000-0000-4000-a000-${String(i).padStart(12, '0')}`)
    for (const id of ids) shownText(id, LABEL, subscribe)
    await turn()
    expect(sentences).toHaveBeenCalledTimes(1)
    expect(sentences.mock.calls[0]?.[0]).toHaveLength(1000)
  })

  it('draws a new value where the label shows, with nothing read again', async () => {
    const { subscribe } = topics()
    shownText(PRICE, LABEL, subscribe)
    await turn()
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is 24 today')
    noteFormulaValues({ [KEY]: num(30) })
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is 30 today')
    expect(sentences).toHaveBeenCalledTimes(1)
  })

  it('shows an error’s token as the row does, and … while a value is pending', async () => {
    const { subscribe } = topics()
    sentences.mockResolvedValue({ [PRICE]: { text: TEXT, values: { [KEY]: { value: { kind: 'error', code: '#DIV/0!', why: 'division-by-zero' } } } } })
    shownText(PRICE, LABEL, subscribe)
    await turn()
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is #DIV/0! today')
    noteFormulaValues({ [KEY]: { pending: true } })
    expect(shownText(PRICE, LABEL, subscribe)).toBe('the price is … today')
  })

  it('reads the node again when a change set names it, and a label no longer its text shows as it is', async () => {
    const { subscribe, notify } = topics()
    shownText(PRICE, LABEL, subscribe)
    await turn()
    sentences.mockResolvedValue({ [PRICE]: { text: 'renamed {=1}', values: {} } })
    notify(`block:${PRICE}`)
    await turn()
    expect(sentences).toHaveBeenCalledTimes(2)
    expect(shownText(PRICE, LABEL, subscribe)).toBe(LABEL)
  })

  it('shows a label whose node holds no formula, or is gone, as it is', async () => {
    const { subscribe } = topics()
    sentences.mockResolvedValue({})
    shownText(PRICE, 'a name with {=x} typed', subscribe)
    await turn()
    expect(shownText(PRICE, 'a name with {=x} typed', subscribe)).toBe('a name with {=x} typed')
  })

  it('takes the node’s text from a surface that holds it, reading only the values', async () => {
    const { subscribe } = topics()
    values.mockResolvedValue({ [KEY]: num(8) })
    expect(shownText(PRICE, LABEL, subscribe, TEXT)).toBe('the price is … today')
    await turn()
    expect(sentences).not.toHaveBeenCalled()
    expect(values).toHaveBeenCalledWith([KEY])
    expect(shownText(PRICE, `  ${LABEL} `.trim(), subscribe, TEXT)).toBe('the price is 8 today')
  })
})
