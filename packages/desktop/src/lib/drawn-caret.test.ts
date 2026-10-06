import { describe, expect, it } from 'vitest'
import { atWrap, chooseCaretBox, toLine, type CaretBox } from './drawn-caret.js'

// A wrapped row's lines, 22px apart, each 18px of glyph box. The caret at a
// wrap is either at the end of one line or the start of the next.
const line = (n: number, x: number): CaretBox => ({ x, top: 100 + 22 * n, height: 18 })
const wrap = { before: line(0, 985), after: line(1, 405) }

describe('chooseCaretBox', () => {
  it('draws off a wrap where the native caret is: the box after', () => {
    const same = { before: line(0, 438), after: line(0, 438) }
    expect(atWrap(same)).toBe(false)
    expect(chooseCaretBox(same, { kind: 'lineEnd' })).toBe(same.after)
  })

  it('falls back to the one box there is', () => {
    expect(chooseCaretBox({ before: line(0, 750), after: null }, { kind: 'none' })).toEqual(line(0, 750))
    expect(chooseCaretBox({ before: null, after: line(0, 405) }, { kind: 'none' })).toEqual(line(0, 405))
    expect(chooseCaretBox({ before: null, after: null }, { kind: 'none' })).toBeNull()
  })

  it('at a wrap, takes the next line unless a gesture says otherwise', () => {
    expect(atWrap(wrap)).toBe(true)
    expect(chooseCaretBox(wrap, { kind: 'none' })).toBe(wrap.after)
  })

  it('Cmd+→ puts it at the upper line’s end', () => {
    expect(chooseCaretBox(wrap, { kind: 'lineEnd' })).toBe(wrap.before)
  })

  it('a click takes the line under the pointer', () => {
    expect(chooseCaretBox(wrap, { kind: 'pointer', y: 109 })).toBe(wrap.before)
    expect(chooseCaretBox(wrap, { kind: 'pointer', y: 131 })).toBe(wrap.after)
    // Between the lines, or past them, the nearer one.
    expect(chooseCaretBox(wrap, { kind: 'pointer', y: 119 })).toBe(wrap.before)
    expect(chooseCaretBox(wrap, { kind: 'pointer', y: 300 })).toBe(wrap.after)
  })

  it('an arrow lands one line from where the caret was', () => {
    // ↓ from the line above the wrap lands on the upper line's end.
    expect(chooseCaretBox(wrap, { kind: 'vertical', dir: 'down', fromTop: 78 })).toBe(wrap.before)
    // ↓ from the upper line lands on the next line's start.
    expect(chooseCaretBox(wrap, { kind: 'vertical', dir: 'down', fromTop: 100 })).toBe(wrap.after)
    // ↑ from two lines down lands on the next line's start; from the next
    // line, on the upper line's end.
    expect(chooseCaretBox(wrap, { kind: 'vertical', dir: 'up', fromTop: 144 })).toBe(wrap.after)
    expect(chooseCaretBox(wrap, { kind: 'vertical', dir: 'up', fromTop: 122 })).toBe(wrap.before)
  })
})

describe('toLine', () => {
  it('grows a glyph box to its line, half the leading above and half below', () => {
    expect(toLine({ x: 40, top: 124.5, height: 17.5 }, 22.5)).toEqual({ x: 40, top: 122, height: 22.5 })
  })

  it('leaves a box its line is no taller than, or a normal line height', () => {
    const b = { x: 40, top: 100, height: 18 }
    expect(toLine(b, 16)).toBe(b)
    expect(toLine(b, NaN)).toBe(b)
  })
})
