import { describe, expect, it } from 'vitest'
import { indent, indentUnit, insertText, newline, outdent } from './code-edit.js'

// The selection is written into the code as `|` (a caret) or `[` … `]`.
function at(marked: string): { code: string; start: number; end: number } {
  const caret = marked.indexOf('|')
  if (caret !== -1) return { code: marked.replace('|', ''), start: caret, end: caret }
  const start = marked.indexOf('[')
  const end = marked.indexOf(']') - 1
  return { code: marked.replace('[', '').replace(']', ''), start, end }
}
function mark({ code, start, end }: { code: string; start: number; end: number }): string {
  return start === end ? `${code.slice(0, start)}|${code.slice(start)}` : `${code.slice(0, start)}[${code.slice(start, end)}]${code.slice(end)}`
}

describe('the code editor\'s edits (C3)', () => {
  it('takes the block\'s own indent, else the language\'s habit', () => {
    expect(indentUnit('def f():\n    return 1', null)).toBe('    ')
    expect(indentUnit('a\n  b\n      c', null)).toBe('  ')
    expect(indentUnit('func f() {\n\treturn\n}', null)).toBe('\t')
    expect(indentUnit('x = 1', 'python')).toBe('    ')
    expect(indentUnit('x := 1', 'go')).toBe('\t')
    expect(indentUnit('', 'sql')).toBe('  ')
  })

  it('keeps the line\'s indent on Enter', () => {
    const e = at('def f():\n    x = 1|')
    expect(mark(newline(e.code, e.start, e.end))).toBe('def f():\n    x = 1\n    |')
    const inIndent = at('  |  x')
    expect(mark(newline(inIndent.code, inIndent.start, inIndent.end))).toBe('  \n  |  x')
    const sel = at('a[bc]d')
    expect(mark(newline(sel.code, sel.start, sel.end))).toBe('a\n|d')
    // A line of indent alone is left empty; the indent goes on.
    const blank = at('  x\n  |')
    expect(mark(newline(blank.code, blank.start, blank.end))).toBe('  x\n\n  |')
  })

  it('indents at the caret to the next stop, or each selected line', () => {
    const caret = at('a|b')
    expect(mark(indent(caret.code, caret.start, caret.end, '  '))).toBe('a |b')
    const lines = at('[one\ntwo]\nthree')
    expect(mark(indent(lines.code, lines.start, lines.end, '  '))).toBe('  [one\n  two]\nthree')
    // A selection that ends at a line's start leaves that line alone.
    const upTo = at('[one\n]two')
    expect(mark(indent(upTo.code, upTo.start, upTo.end, '\t'))).toBe('\t[one\n]two')
  })

  it('outdents each line it touches, by one indent or what it has', () => {
    const one = at('    x|')
    expect(mark(outdent(one.code, one.start, one.end, '  '))).toBe('  x|')
    const lines = at('  [a\n b\nc]')
    expect(mark(outdent(lines.code, lines.start, lines.end, '  '))).toBe('[a\nb\nc]')
    const inIndent = at('  | x')
    expect(mark(outdent(inIndent.code, inIndent.start, inIndent.end, '    '))).toBe('|x')
    const tab = at('\t\tx|')
    expect(mark(outdent(tab.code, tab.start, tab.end, '\t'))).toBe('\tx|')
  })

  it('inserts text in place of the selection', () => {
    expect(mark(insertText('abcd', 1, 3, 'X\nY'))).toBe('aX\nY|d')
  })
})
