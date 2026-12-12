// An open formula in a sentence, live (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.16): its result asked of `formula_preview` with the row as THIS and the
// `inline` flag, as it opens and once the typing pauses, painted on the chip
// for its closing mark to draw; an older answer dropped; nothing asked for an
// empty body; nothing painted after it closes. Every example is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormulaPreview } from '@aleph/shared'
import { setEditorContent } from './editor-dom.js'
import { openChip } from './inline-formula-edit.js'
import { liveFormula, type LiveFormulaCalls } from './inline-formula-live.js'
import { LINKS_PAUSE_MS } from './formula-link-values.js'
import { INSERT_EVENT } from './insert-link.js'

const ROW = 'row-0001'

let el: HTMLDivElement
let asked: Array<{ self: string; body: string; inline: boolean | undefined; answer: (p: FormulaPreview) => void }>
const calls: LiveFormulaCalls = {
  preview: (args) =>
    new Promise((resolve) => {
      asked.push({ self: args.self, body: args.body, inline: args.inline, answer: resolve })
    }),
}

/** The row showing `content`, its first chip open. */
function opened(content: string): HTMLElement {
  setEditorContent(el, content)
  const chip = el.querySelector<HTMLElement>('.inline-formula')
  if (chip === null) throw new Error('no chip')
  openChip(el, chip, 'end')
  return chip
}

/** What the closing mark draws after `→`. */
const drawn = (chip: HTMLElement) => chip.lastElementChild?.getAttribute('data-formula-value') ?? null

beforeEach(() => {
  vi.useFakeTimers()
  el = document.createElement('div')
  el.contentEditable = 'true'
  document.body.appendChild(el)
  asked = []
})

afterEach(() => {
  el.remove()
  vi.useRealTimers()
})

describe('the live result', () => {
  it('asks as the chip opens, with the row as THIS and the inline flag, and paints the answer', async () => {
    const chip = opened('we have {=1+2} left')
    const stop = liveFormula(el, chip, ROW, calls)
    expect(asked.map((a) => [a.self, a.body, a.inline])).toEqual([[ROW, '1+2', true]])
    asked[0]?.answer({ value: { kind: 'number', value: 3 } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('3')
    expect(chip.getAttribute('data-formula-state')).toBe('value')
    stop()
  })

  it('asks again once the typing pauses, and drops an older answer', async () => {
    const chip = opened('we have {=1+2} left')
    const stop = liveFormula(el, chip, ROW, calls)
    const body = chip.querySelector('.formula-body')
    if (body?.firstChild == null) throw new Error('no body')
    body.firstChild.textContent = '1+2*5'
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(LINKS_PAUSE_MS - 1)
    expect(asked).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(asked.map((a) => a.body)).toEqual(['1+2', '1+2*5'])
    asked[1]?.answer({ value: { kind: 'number', value: 11 } })
    asked[0]?.answer({ value: { kind: 'number', value: 3 } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('11')
    // A pick put in is no input: it asks too.
    el.dispatchEvent(new CustomEvent(INSERT_EVENT, { detail: { content: '', from: 0, to: 0 } }))
    await vi.advanceTimersByTimeAsync(LINKS_PAUSE_MS)
    expect(asked).toHaveLength(3)
    stop()
  })

  it('asks nothing for an empty body, shows pending while unanswered or too long, and paints nothing once stopped', async () => {
    const empty = opened('a {=} b')
    const stopEmpty = liveFormula(el, empty, ROW, calls)
    expect(asked).toHaveLength(0)
    expect(drawn(empty)).toBeNull()
    stopEmpty()
    const chip = opened('a {=SUM(1;2)} b')
    const stop = liveFormula(el, chip, ROW, calls)
    asked[0]?.answer({ tooLong: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('…')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(LINKS_PAUSE_MS)
    stop()
    asked[1]?.answer({ value: { kind: 'number', value: 3 } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('…')
  })

  it('waits with … while what is typed can’t be read yet, and shows the error to a press and any other error (backlog #1575)', async () => {
    const chip = opened('costs {=[@} here')
    const stop = liveFormula(el, chip, ROW, calls)
    // Opened by a press: its error and its words, which the press came to read.
    asked[0]?.answer({ value: { kind: 'error', code: '#ERROR!', why: 'parse' } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('#ERROR!')
    // Typed, still half done: … until it can be read.
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(LINKS_PAUSE_MS)
    asked[1]?.answer({ value: { kind: 'error', code: '#ERROR!', why: 'parse' } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('…')
    expect(chip.getAttribute('data-formula-words')).toBeNull()
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(LINKS_PAUSE_MS)
    asked[2]?.answer({ value: { kind: 'error', code: '#DIV/0!', why: 'division-by-zero' } })
    await vi.advanceTimersByTimeAsync(0)
    expect(drawn(chip)).toBe('#DIV/0!')
    expect(chip.getAttribute('data-formula-state')).toBe('error')
    stop()
  })
})
