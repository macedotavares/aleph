import { describe, expect, it } from 'vitest'
import type { Emphasis, InlinePiece } from './org-code.js'
import { emphasisClosedAt, emphasisKey, plainInline, readStyled, writeInline, type InlineSegment } from './org-inline.js'

const ZWSP = '​'

/** `s` read as pieces, links (`[[…]]`) kept whole, each as `text{styles}`. */
function read(s: string): string[] {
  const segments: InlineSegment[] = []
  let at = 0
  for (const m of s.matchAll(/\[\[[^\]]*\]\[[^\]]*\]\]/g)) {
    if (m.index! > at) segments.push({ kind: 'text', text: s.slice(at, m.index) })
    segments.push({ kind: 'atom', text: m[0] })
    at = m.index! + m[0].length
  }
  if (at < s.length) segments.push({ kind: 'text', text: s.slice(at) })
  return readStyled(segments).map(p => {
    const body = p.kind === 'atom' ? `<${segments[p.index]!.text}>` : p.kind === 'code' ? `~${p.text}~` : p.text
    return p.em.length === 0 ? body : `${body}{${emphasisKey(p.em)}}`
  })
}

describe('reading emphasis as Org 9.8.7 reads it', () => {
  // Each case was put to `org-element-parse-secondary-string` in batch Emacs.
  it.each<[string, string[]]>([
    ['*/x/*', ['x{bold italic}']],
    ['/*x*/', ['x{bold italic}']],
    ['*a /b/ c*', ['a {bold}', 'b{bold italic}', ' c{bold}']],
    ['*a /b/*', ['a {bold}', 'b{bold italic}']],
    ['_u_', ['u{underline}']],
    ['+s+', ['s{strike}']],
    ['*bold [[id:x][Ana]]*', ['bold {bold}', '<[[id:x][Ana]]>{bold}']],
    ['un*bold*s', ['un*bold*s']],
    [`un${ZWSP}*bold*${ZWSP}s`, ['un', 'bold{bold}', 's']],
    ['*a* /b/', ['a{bold}', ' ', 'b{italic}']],
    ['*~code~*', ['~code~{bold}']],
    ['+*x*+', ['x{bold strike}']],
    ['*a*/b/', ['*a*/b/']],
    ['*a* */b/*', ['a{bold}', ' ', 'b{bold italic}']],
    // C2's code, unchanged: `==h==` is verbatim.
    ['a ==h== b', ['a ', '~=h=~', ' b']],
    ['2*3*4', ['2*3*4']],
  ])('%s', (s, pieces) => {
    expect(read(s)).toEqual(pieces)
  })

  it('reads as plain text without markers', () => {
    expect(plainInline('*bold* and /italic/ with ~code~')).toBe('bold and italic with code')
    expect(plainInline('2*3*4')).toBe('2*3*4')
  })
})

const P = (text: string, ...em: Emphasis[]): InlinePiece => ({ kind: 'text', text, em })

describe('writing emphasis', () => {
  it.each<[InlinePiece[], string]>([
    [[P('bold', 'bold')], '*bold*'],
    [[P('a '), P('b', 'italic'), P(' c')], 'a /b/ c'],
    [[P('x', 'bold', 'italic')], '*/x/*'],
    [[P('a ', 'bold'), P('b', 'bold', 'italic'), P(' c', 'bold')], '*a /b/ c*'],
    // An emphasis inside a word: escaped on both sides.
    [[P('un'), P('bold', 'bold'), P('s')], `un${ZWSP}*bold*${ZWSP}s`],
    // Spaces at an emphasis's edges go outside it.
    [[P('a'), P(' b ', 'bold'), P('c')], 'a *b* c'],
    // Two emphases side by side.
    [[P('a', 'bold'), P('b', 'italic')], `*a*${ZWSP}/b/`],
    // Overlapping, not nested: italic closes and opens again.
    [[P('a ', 'bold'), P('b', 'bold', 'italic'), P(' c', 'italic')], '*a /b/* /c/'],
    // A link inside bold.
    [[P('see ', 'bold'), { kind: 'raw', text: '[[id:x][Ana]]', em: ['bold'] }], '*see [[id:x][Ana]]*'],
    // Code inside bold.
    [[{ kind: 'code', text: 'npm', mark: '~', em: ['bold'] }], '*~npm~*'],
  ])('%j', (pieces, out) => {
    expect(writeInline(pieces)).toBe(out)
  })

  it('escapes text that would read as emphasis', () => {
    expect(read(writeInline([P('a *b* c')]))).toEqual(['a *b* c'])
    expect(read(writeInline([P('*x* and /y/ and _z_')]))).toEqual(['*x* and /y/ and _z_'])
  })

  it('escapes a closing marker inside the text it closes', () => {
    const out = writeInline([P('a* b', 'bold')])
    expect(read(out)).toEqual(['a* b{bold}'])
  })

  it('reads back what it writes, for random styled runs', () => {
    // A seeded walk over the characters and styles that make trouble.
    let seed = 7
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % n
    }
    const ALPHABET = ['a', 'b', ' ', '*', '/', '_', '+', '~', '=', '-', '(', ')', '.', ',']
    const STYLES: Emphasis[] = ['bold', 'italic', 'underline', 'strike']
    for (let n = 0; n < 3000; n++) {
      const pieces: InlinePiece[] = []
      const count = 1 + rand(5)
      for (let k = 0; k < count; k++) {
        let text = ''
        for (let c = 1 + rand(5); c > 0; c--) text += ALPHABET[rand(ALPHABET.length)]
        const em = STYLES.filter(() => rand(3) === 0)
        if (rand(8) === 0) pieces.push({ kind: 'raw', text: '[[id:x][A]]', em })
        else if (rand(8) === 0) pieces.push({ kind: 'code', text: text.replace(/[~=]/g, 'c'), mark: '~', em })
        else pieces.push({ kind: 'text', text, em })
      }
      const written = writeInline(pieces)
      // What the pieces mean, after Org's limits: written again from what
      // was read, it is the same text.
      const again = readStyled(segmentsOf(written)).map(toPiece(written))
      expect(writeInline(again), JSON.stringify(pieces)).toBe(written)
      // And every character keeps its styles, but a space at a style's edge.
      const want = styledChars(pieces)
      const got = styledChars(again)
      expect(got.map(c => c.ch).join(''), JSON.stringify(pieces)).toBe(want.map(c => c.ch).join(''))
      want.forEach((c, i) => {
        if (c.ch.trim() !== '') expect(got[i]!.em, `${JSON.stringify(pieces)} at ${i}`).toBe(c.em)
      })
    }
  })
})

/** Each character (a link as one) with its styles, code marked. */
function styledChars(pieces: readonly InlinePiece[]): Array<{ ch: string; em: string }> {
  const out: Array<{ ch: string; em: string }> = []
  for (const p of pieces) {
    const em = emphasisKey(p.em)
    if (p.kind === 'raw') out.push({ ch: '@', em })
    else for (const ch of p.text.replace(/\u200b/g, '')) out.push({ ch: p.kind === 'code' && ch.trim() !== '' ? `~${ch}` : ch, em })
  }
  return out
}

function segmentsOf(s: string): InlineSegment[] {
  const out: InlineSegment[] = []
  let at = 0
  for (const m of s.matchAll(/\[\[id:x\]\[A\]\]/g)) {
    if (m.index! > at) out.push({ kind: 'text', text: s.slice(at, m.index) })
    out.push({ kind: 'atom', text: m[0] })
    at = m.index! + m[0].length
  }
  if (at < s.length) out.push({ kind: 'text', text: s.slice(at) })
  return out
}

const toPiece = (s: string) => {
  const segs = segmentsOf(s)
  return (p: ReturnType<typeof readStyled>[number]): InlinePiece =>
    p.kind === 'atom' ? { kind: 'raw', text: segs[p.index]!.text, em: p.em } : p
}

describe('a closing marker typed at the caret', () => {
  it('closes an emphasis by Org’s rule', () => {
    expect(emphasisClosedAt('see *bold*', 10)).toEqual({ start: 4, end: 10, em: 'bold' })
    expect(emphasisClosedAt('see *bold* now', 10)).toEqual({ start: 4, end: 10, em: 'bold' })
    expect(emphasisClosedAt('2*3*', 4)).toBeNull()
    expect(emphasisClosedAt('see *bold *', 11)).toBeNull()
    expect(emphasisClosedAt('see *bold*x', 10)).toBeNull()
  })
})
