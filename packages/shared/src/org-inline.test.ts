import { describe, expect, it } from 'vitest'
import type { Emphasis, InlinePiece } from './org-code.js'
import { codeStyles, emphasisClosedAt, emphasisKey, plainInline, readStyled, settleHighlight, textToContent, writeInline, type InlineSegment } from './org-inline.js'
import { FILE_FORMULA_OPTIONS, formulaOptionsFor } from './formula/canonical.js'
import { present } from './present.js'
import { contentPieces } from './row-text.js'

const ZWSP = '​'

/** `s` read as pieces, links (`[[…]]`) kept whole, each as `text{styles}`. */
function read(s: string): string[] {
  const segments: InlineSegment[] = []
  let at = 0
  for (const m of s.matchAll(/\[\[[^\]]*\]\[[^\]]*\]\]/g)) {
    if (present(m.index) > at) segments.push({ kind: 'text', text: s.slice(at, m.index) })
    segments.push({ kind: 'atom', text: m[0] })
    at = present(m.index) + m[0].length
  }
  if (at < s.length) segments.push({ kind: 'text', text: s.slice(at) })
  return readStyled(segments).map(p => {
    const body = p.kind === 'atom' ? `<${present(segments[p.index]).text}>` : p.kind === 'code' ? `~${p.text}~` : p.text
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
    ['2*3*4', ['2*3*4']],
  ])('%s', (s, pieces) => {
    expect(read(s)).toEqual(pieces)
  })

  it('reads as plain text without markers', () => {
    expect(plainInline('*bold* and /italic/ with ~code~')).toBe('bold and italic with code')
    expect(plainInline('2*3*4')).toBe('2*3*4')
    expect(plainInline('a ==marked== b')).toBe('a marked b')
  })
})

describe('reading highlight, `==text==`', () => {
  // Org reads each as verbatim (batch Emacs, docs/plans/selection-toolbar.md);
  // Aleph reads highlight ahead of C2's `=code=`.
  it.each<[string, string[]]>([
    ['==hi==', ['hi{highlight}']],
    ['a ==hi there== b', ['a ', 'hi there{highlight}', ' b']],
    ['*==x==*', ['x{bold highlight}']],
    ['==*x*==', ['x{bold highlight}']],
    ['==~c~ x==', ['~c~{highlight}', ' x{highlight}']],
    ['==x==, y', ['x{highlight}', ', y']],
    // Where no closing `==` fits, `=` is C2's code as before.
    ['=a==b=', ['~a==b~']],
    ['a =b= c', ['a ', '~b~', ' c']],
    ['==x=', ['~=x~']],
    ['un==x==s', ['un==x==s']],
    ['== x==', ['~= x=~']],
  ])('%s', (s, pieces) => {
    expect(read(s)).toEqual(pieces)
  })

  it('joins a highlight split around a link', () => {
    expect(read('==see== [[id:x][Ana]] ==now==')).toEqual(['see {highlight}', '<[[id:x][Ana]]>{highlight}', ' now{highlight}'])
    expect(read('==a==[[id:x][A]]\u200b==b==')).toEqual(['a{highlight}', '<[[id:x][A]]>{highlight}', 'b{highlight}'])
    // Two links side by side, and the other styles kept.
    expect(read('*==a== [[id:x][A]] [[id:y][B]] ==b==*')).toEqual([
      'a {bold highlight}', '<[[id:x][A]]>{bold highlight}', ' {bold highlight}', '<[[id:y][B]]>{bold highlight}', ' b{bold highlight}',
    ])
    // A link with highlight on one side only stays out of it.
    expect(read('==a== [[id:x][A]] b')).toEqual(['a{highlight}', ' ', '<[[id:x][A]]>', ' b'])
    // Spaces alone between two highlights keep them two.
    expect(read('==a== ==b==')).toEqual(['a{highlight}', ' ', 'b{highlight}'])
    // A link inside a highlight, as an Obsidian file or a hand edit has it.
    expect(read('==see [[id:x][Ana]] now==')).toEqual(['see {highlight}', '<[[id:x][Ana]]>{highlight}', ' now{highlight}'])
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
    // Code Org would read as closing the style around it goes without it.
    [[{ kind: 'code', text: '+-', mark: '~', em: ['strike'] }], '~+-~'],
    // Highlight, innermost.
    [[P('x', 'bold', 'highlight')], '*==x==*'],
    [[P('a '), P('b', 'highlight'), P(' c')], 'a ==b== c'],
    // A link leaves the highlight; the spaces beside it go with it.
    [[P('see ', 'highlight'), { kind: 'raw', text: '[[id:x][Ana]]', em: ['highlight'] }, P(' now', 'highlight')], '==see== [[id:x][Ana]] ==now=='],
    // Verbatim starting with `=` is written as code.
    [[{ kind: 'code', text: '=x=', mark: '=' }], '~=x=~'],
    [[{ kind: 'code', text: 'x=', mark: '=' }], '=x=='],
    [[{ kind: 'code', text: 'x', mark: '=' }], '=x='],
  ])('%j', (pieces, out) => {
    expect(writeInline(pieces)).toBe(out)
  })

  it('escapes text that would read as emphasis', () => {
    expect(read(writeInline([P('a *b* c')]))).toEqual(['a *b* c'])
    expect(read(writeInline([P('*x* and /y/ and _z_')]))).toEqual(['*x* and /y/ and _z_'])
  })

  it('escapes text that would read as highlight', () => {
    expect(read(writeInline([P('a ==b== c')]))).toEqual(['a ==b== c'])
    expect(read(writeInline([P('x', 'highlight'), P('==y==')]))).toEqual(['x{highlight}', '==y=='])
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
    const ALPHABET = ['a', 'b', ' ', '*', '/', '_', '+', '~', '=', '=', '-', '(', ')', '.', ',']
    const STYLES: Emphasis[] = ['bold', 'italic', 'underline', 'strike', 'highlight']
    for (let n = 0; n < 3000; n++) {
      const pieces: InlinePiece[] = []
      const count = 1 + rand(5)
      for (let k = 0; k < count; k++) {
        let text = ''
        for (let c = 1 + rand(5); c > 0; c--) text += String(ALPHABET[rand(ALPHABET.length)])
        const em = STYLES.filter(() => rand(3) === 0)
        const raw = rand(8) === 0
        if (raw) pieces.push({ kind: 'raw', text: '[[id:x][A]]', em })
        else if (rand(8) === 0) pieces.push({ kind: 'code', text: text.replace(/[~=]/g, 'c'), mark: '~', em })
        else pieces.push({ kind: 'text', text, em })
      }
      const written = writeInline(pieces)
      // What the pieces mean, after Org's limits: written again from what
      // was read, it is the same text.
      const again = readStyled(segmentsOf(written)).map(toPiece(written))
      expect(writeInline(again), JSON.stringify(pieces)).toBe(written)
      // And every character keeps its styles, but a space at a style's edge,
      // links taking highlight by the settling rule.
      const want = styledChars(settleHighlight(pieces, p => p.kind === 'raw').map(p =>
        p.kind === 'code' ? { ...p, em: codeStyles(p.text.trim(), p.mark, p.em ?? []) } : p,
      ))
      const got = styledChars(again)
      expect(got.map(c => c.ch).join(''), JSON.stringify(pieces)).toBe(want.map(c => c.ch).join(''))
      const slips = want.flatMap((c, i) => (c.ch.trim() !== '' && !Object.is(present(got[i]).em, c.em) ? [i] : []))
      expect(slips, `${JSON.stringify(pieces)}: the characters whose emphasis moved`).toEqual([])
    }
  })
})

describe('writing a formula in a sentence (FX5)', () => {
  const F = (body: string, ...em: Emphasis[]): InlinePiece => ({ kind: 'formula', body, em })
  const kinds = (written: string) => contentPieces(written).map(p => (p.kind === 'formula' ? `{=${p.body}}` : p.text) + (p.em?.length ? `{${emphasisKey(p.em)}}` : ''))

  it('writes it whole between {= and }, with emphasis around it as around a link', () => {
    expect(writeInline([P('we have '), F('[[id:a][Left]]'), P(' left')])).toBe('we have {=[[id:a][Left]]} left')
    expect(writeInline([P('bold ', 'bold'), F('[[id:a][L]]', 'bold'), P(' end', 'bold')])).toBe('*bold {=[[id:a][L]]} end*')
    expect(writeInline([F('1+2', 'italic')])).toBe('/{=1+2}/')
    // After a closing marker, as before any character that ends no word.
    expect(writeInline([P('a', 'bold'), F('1')])).toBe(`*a*${ZWSP}{=1}`)
  })

  it('ends with the escapes Emacs needs, fresh each time', () => {
    expect(writeInline([P('we have '), F('[[id:a][Left]]*2'), P(' left, a=.')])).toBe(`we have {=${ZWSP}[[id:a][Left]]*2} left, a=.`)
    expect(writeInline([P('bold ', 'bold'), F('2* 3', 'bold'), P(' end', 'bold')])).toBe(`*bold {=2${ZWSP}* 3} end*`)
    // An escape the body came with goes when the heading needs it no longer.
    expect(writeInline([F(`${ZWSP}[[id:a][Left]]*2`), P(' left')])).toBe('{=[[id:a][Left]]*2} left')
  })

  it('leaves highlight out of it, as out of a link, and the reader joins the two sides', () => {
    const written = writeInline([P('see ', 'highlight'), F('1+2', 'highlight'), P(' now', 'highlight')])
    // Emacs would read verbatim from the formula's `=` to the last one: it takes the escape.
    expect(written).toBe(`==see== {=${ZWSP}1+2} ==now==`)
    expect(kinds(written)).toEqual(['see {highlight}', '{=1+2}{highlight}', ' now{highlight}'])
  })

  it('keeps a {=…} held as text a text, with a zero-width space between its { and =', () => {
    expect(writeInline([P('type {=1+2} here')])).toBe(`type {${ZWSP}=1+2} here`)
    expect(kinds(`type {${ZWSP}=1+2} here`)).toEqual(['type {=1+2} here'])
    // Across pieces too, and beside a formula that is one.
    expect(writeInline([P('{='), { kind: 'raw', text: '[[id:a][L]]' }, P('}')])).toBe(`{${ZWSP}=[[id:a][L]]}`)
    const both = writeInline([P('{=1} and '), F('2')])
    expect(both).toBe(`{${ZWSP}=1} and {=2}`)
    expect(kinds(both)).toEqual(['{=1} and ', '{=2}'])
    // A `{=` no `}` closes is plain text already.
    expect(writeInline([P('a {=1 b')])).toBe('a {=1 b')
  })

  it('writes a body that would end early, or never, as the text it is', () => {
    expect(writeInline([P('a '), F('1}+{2')])).toBe(`a {${ZWSP}=1}+{2}`)
    expect(kinds(`a {${ZWSP}=1}+{2}`)).toEqual(['a {=1}+{2}'])
    expect(writeInline([F('"open')])).toBe('{="open}')
    expect(kinds('{="open}')).toEqual(['{="open}'])
  })
})

describe('text typed or pasted as a row\'s text (backlog #1570)', () => {
  const kinds = (written: string) => contentPieces(written).map(p => (p.kind === 'formula' ? `{=${p.body}}` : `${p.kind}:${p.text}`))

  it('reads each whole {=…} as a formula in a sentence, as the editor wraps one', () => {
    const written = textToContent('a {=1+2} b {=2*5}', FILE_FORMULA_OPTIONS)
    expect(written).toBe('a {=1+2} b {=2*5}')
    expect(kinds(written)).toEqual(['text:a ', '{=1+2}', 'text: b ', '{=2*5}'])
    // With a link in it, and the escapes Emacs needs.
    const linked = textToContent('we have {=[[id:a][Left]]*2} left, a=.', FILE_FORMULA_OPTIONS)
    expect(linked).toBe(`we have {=${ZWSP}[[id:a][Left]]*2} left, a=.`)
    expect(kinds(linked)).toEqual(['text:we have ', '{=[[id:a][Left]]*2}', 'text: left, a=.'])
  })

  it('stores a body typed at a comma workspace\'s marks as the file keeps it', () => {
    const written = textToContent('x {=sum(1,5;2)} y', formulaOptionsFor(','))
    expect(written).toBe('x {=SUM(1.5;2)} y')
    // Read back and written again, the text stays.
    expect(textToContent(written, FILE_FORMULA_OPTIONS)).toBe(written)
  })

  it('keeps as text a {=…} in code, one escaped, and one no } closes', () => {
    expect(kinds(textToContent('`{=1}` and {=2}', FILE_FORMULA_OPTIONS))).toEqual(['code:{=1}', 'text: and ', '{=2}'])
    expect(textToContent(`a {${ZWSP}=1} b`, FILE_FORMULA_OPTIONS)).toBe(`a {${ZWSP}=1} b`)
    expect(textToContent('a {=1 b', FILE_FORMULA_OPTIONS)).toBe('a {=1 b')
    // A link that starts first keeps its label's {= as label text.
    const label = textToContent('[[id:a][odd {=x} name]] {=1}', FILE_FORMULA_OPTIONS)
    expect(label).toBe('[[id:a][odd {=x} name]] {=1}')
    expect(contentPieces(label).map(p => p.kind)).toEqual(['raw', 'text', 'formula'])
  })
})

/** Each character (a link as one) with its styles, code marked. */
function styledChars(pieces: readonly InlinePiece[]): Array<{ ch: string; em: string }> {
  const out: Array<{ ch: string; em: string }> = []
  for (const p of pieces) {
    const em = emphasisKey(p.em)
    if (p.kind === 'raw' || p.kind === 'formula') out.push({ ch: '@', em })
    else for (const ch of p.text.replace(/\u200b/g, '')) out.push({ ch: p.kind === 'code' && ch.trim() !== '' ? `~${ch}` : ch, em })
  }
  return out
}

function segmentsOf(s: string): InlineSegment[] {
  const out: InlineSegment[] = []
  let at = 0
  for (const m of s.matchAll(/\[\[id:x\]\[A\]\]/g)) {
    if (present(m.index) > at) out.push({ kind: 'text', text: s.slice(at, m.index) })
    out.push({ kind: 'atom', text: m[0] })
    at = present(m.index) + m[0].length
  }
  if (at < s.length) out.push({ kind: 'text', text: s.slice(at) })
  return out
}

const toPiece = (s: string) => {
  const segs = segmentsOf(s)
  return (p: ReturnType<typeof readStyled>[number]): InlinePiece =>
    p.kind === 'atom' ? { kind: 'raw', text: present(segs[p.index]).text, em: p.em } : p
}

describe('a closing marker typed at the caret', () => {
  it('closes an emphasis by Org’s rule', () => {
    expect(emphasisClosedAt('see *bold*', 10)).toEqual({ start: 4, end: 10, em: 'bold' })
    expect(emphasisClosedAt('see *bold* now', 10)).toEqual({ start: 4, end: 10, em: 'bold' })
    expect(emphasisClosedAt('2*3*', 4)).toBeNull()
    expect(emphasisClosedAt('see *bold *', 11)).toBeNull()
    expect(emphasisClosedAt('see *bold*x', 10)).toBeNull()
  })

  it('closes a highlight on its second `=`', () => {
    expect(emphasisClosedAt('see ==this==', 12)).toEqual({ start: 4, end: 12, em: 'highlight' })
    expect(emphasisClosedAt('see ==this=', 11)).toBeNull()
    expect(emphasisClosedAt('====', 4)).toBeNull()
  })
})
