import { describe, expect, it } from 'vitest'
import { inlineFormulaSpans, readInlineFormulaAt } from '../link-spans.js'
import { ZWSP, type InlinePiece } from '../org-code.js'
import { codeStyles, emphasisKey, settleHighlight, writeInline } from '../org-inline.js'
import { contentPieces, contentToPlainText } from '../row-text.js'
import { bareInlineBody, escapeInlineFormulas, plainInlineFormula, shownInlineBody, storedInlineBody } from './inline.js'
import { INLINE_FORMULA_MEASURED, inlineFormulaSamples } from './inline-samples.js'
import { FILE_FORMULA_OPTIONS, formulaOptionsFor } from './canonical.js'
import { parseFormula } from './parse.js'
import { withoutEscapes } from './stored.js'

// A formula in a sentence (FX5, docs/plans/fx5-formulas-in-a-sentence.md):
// where one starts and ends, what it reads as in plain text, and the
// escapes that make Emacs read it as text.

const cut = (s: string) => inlineFormulaSpans(s).map(([a, b]) => s.slice(a, b))

describe('where a formula in a sentence ends', () => {
  it('at the first } outside a string, a link and a nested pair of braces', () => {
    expect(readInlineFormulaAt('we have {=1+2} left', 8)).toEqual({ end: 14, body: '1+2' })
    expect(cut('a {=IF(1;"}";"{")} b')).toEqual(['{=IF(1;"}";"{")}'])
    expect(cut('a {="say ""}"" twice"} b')).toEqual(['{="say ""}"" twice"}'])
    expect(cut('a {=LEN([[id:a][odd } name]])} b')).toEqual(['{=LEN([[id:a][odd } name]])}'])
    expect(cut('a {=SUM({1;2};{3})} b')).toEqual(['{=SUM({1;2};{3})}'])
    expect(cut('{=} and {=1}{=2}')).toEqual(['{=}', '{=1}', '{=2}'])
  })

  it('nowhere when no } closes it: the text is plain text', () => {
    expect(cut('a {=1+2 b')).toEqual([])
    expect(cut('a {="open} b')).toEqual([])
    expect(cut('a {=SUM({1;2} b')).toEqual([])
    expect(readInlineFormulaAt('a {=1} b', 0)).toBeNull()
  })

  it('never with a zero-width space between { and =', () => {
    expect(cut(`a {${ZWSP}=1+2} b`)).toEqual([])
  })

  it('by the leftmost: a link that starts first keeps a {= in its label, and a formula that starts first its links', () => {
    expect(cut('see [[id:a][we have {=1} left]] and {=[[id:b][B]]*2}')).toEqual(['{=[[id:b][B]]*2}'])
    expect(cut('{=[[id:b][odd {=x} name]]} tail')).toEqual(['{=[[id:b][odd {=x} name]]}'])
  })
})

describe('a formula in a sentence as plain text, and as its key reads it', () => {
  const label = (link: string) => contentToPlainText(link)

  it('reads with each link by its label and no zero-width space', () => {
    expect(plainInlineFormula(`${ZWSP}[[id:a][Left]]*2`, label)).toBe('{=Left*2}')
    expect(plainInlineFormula(`IF([[id:a][A]]="x${ZWSP}";1;0)`, label)).toBe('{=IF(A="x";1;0)}')
  })

  it('gives its key no label and no zero-width space, so a rename and an escape leave it as it was', () => {
    expect(bareInlineBody(`${ZWSP}[[id:a][Left]]*2`)).toBe('[[id:a]]*2')
    expect(bareInlineBody('[[id:a][Remaining]]*2')).toBe('[[id:a]]*2')
    expect(bareInlineBody('[[id:a]]+[[file:assets/a.csv][a.csv]]')).toBe('[[id:a]]+[[file:assets/a.csv]]')
    expect(bareInlineBody('LEN([[https://example.org][the site]])')).toBe('LEN([[https://example.org][the site]])')
  })
})

describe('escapeInlineFormulas', () => {
  it('gives each heading the plan measured in Emacs the escape that was measured', () => {
    for (const [typed, escaped] of INLINE_FORMULA_MEASURED) expect(escapeInlineFormulas(typed), typed).toBe(escaped)
  })

  it('gives a text with no formula back as it is', () => {
    for (const text of ['say =b= and *c*', 'a {=1 b', `a {${ZWSP}=1} b`, '']) expect(escapeInlineFormulas(text)).toBe(text)
  })

  it('puts the space after the opening marker when the closing one is a = no space can come before', () => {
    // After `{` the formula would start no longer; after `<` or `>` the operator would split.
    expect(escapeInlineFormulas('=a {=1<= 2} b')).toBe(`=${ZWSP}a {=${ZWSP}1<= 2} b`)
    expect(escapeInlineFormulas('=a {=1>= 2} b')).toBe(`=${ZWSP}a {=${ZWSP}1>= 2} b`)
    expect(escapeInlineFormulas('=a {=[[id:a][A]]= 2} b')).toBe(`=${ZWSP}a {=${ZWSP}[[id:a][A]]= 2} b`)
    // Before any other closing marker a space can come, as measured.
    expect(escapeInlineFormulas('=a {=1+[[id:a][A]]= 2} b')).toBe(`=a {=1+[[id:a][A]]${ZWSP}= 2} b`)
  })

  it('escapes the marker its own space lets open, so Aleph reads the text as it did', () => {
    expect(escapeInlineFormulas('=*b* {=[[id:a][L]]}')).toBe(`=${ZWSP}*${ZWSP}b* {=[[id:a][L]]}`)
    expect(escapeInlineFormulas('_u x_{=1}')).toBe(`_${ZWSP}u x_${ZWSP}{=1}`)
  })

  it('reads emphasis inside emphasis, its contents’ edges counting as a line’s', () => {
    expect(escapeInlineFormulas('*/we {=1/ 2} x/*')).toBe(`*/we {=1${ZWSP}/ 2} x/*`)
  })

  it('stops a superscript and a subscript in a formula, and leaves an underline that opens on one', () => {
    expect(escapeInlineFormulas('{=2^3}')).toBe(`{=2^${ZWSP}3}`)
    expect(escapeInlineFormulas('{=[[id:a][Side]]^2+x_1}')).toBe(`{=[[id:a][Side]]^${ZWSP}2+x_${ZWSP}1}`)
    expect(escapeInlineFormulas('{=2 ^ 3}')).toBe('{=2 ^ 3}')
    expect(escapeInlineFormulas('*_{=1}_*')).toBe('*_{=1}_*')
    expect(escapeInlineFormulas('a^(1 {=2)+(3} b')).toBe(`a^${ZWSP}(1 {=2)+(3} b`)
  })

  it('leaves out a space that would change what Aleph reads', () => {
    // Emacs reads verbatim from the first `=` to the highlight's opening
    // marker, then opens on the first `=` of its closing one and closes in
    // the second formula. A space there would split the highlight's marker.
    // Emacs keeps its reading of this one; Aleph's highlight stays whole.
    const text = '=x {=1} ==),--== {=2<=[[id:a][L]]}'
    expect(escapeInlineFormulas(text)).toBe(text)
    expect(contentPieces(text).map((p) => [p.kind, emphasisKey(p.em)])).toEqual([
      ['text', ''],
      ['formula', ''],
      ['text', ''],
      ['text', 'highlight'],
      ['text', ''],
      ['formula', ''],
    ])
  })

  it('changes no formula: each body parses to the same tree without its escapes', () => {
    for (const [, escaped] of INLINE_FORMULA_MEASURED) {
      for (const [start, end] of inlineFormulaSpans(escaped)) {
        const body = escaped.slice(start + 2, end - 1)
        const tree = (text: string) =>
          JSON.stringify(parseFormula(`=${text}`, FILE_FORMULA_OPTIONS)?.body, (k, v: unknown) => (k === 'from' || k === 'to' ? undefined : v))
        expect(tree(withoutEscapes(body)), escaped).toBe(tree(body.replaceAll(ZWSP, '')))
      }
    }
  })

  it('applied twice is applied once', () => {
    for (const [typed] of INLINE_FORMULA_MEASURED) {
      const once = escapeInlineFormulas(typed)
      expect(escapeInlineFormulas(once), typed).toBe(once)
    }
    for (const pieces of inlineFormulaSamples(200)) {
      const once = writeInline(pieces)
      expect(escapeInlineFormulas(once), JSON.stringify(pieces)).toBe(once)
    }
  })
})

/** Each character (a link as one, a formula as one with its body) with its styles, code marked. */
function styledChars(pieces: readonly InlinePiece[]): Array<{ ch: string; em: string }> {
  const out: Array<{ ch: string; em: string }> = []
  for (const p of pieces) {
    const em = emphasisKey(p.em)
    if (p.kind === 'raw') out.push({ ch: '@', em })
    else if (p.kind === 'formula') out.push({ ch: `{=${p.body}}`, em })
    else for (const ch of p.text.replaceAll(ZWSP, '')) out.push({ ch: p.kind === 'code' && ch.trim() !== '' ? `~${ch}` : ch, em })
  }
  return out
}

describe('a heading with formulas, written and read back', () => {
  it('holds the same pieces, for 200 headings of text, emphasis, code, links and formulas heavy with markers', () => {
    let formulas = 0
    for (const pieces of inlineFormulaSamples(200)) {
      const written = writeInline(pieces)
      const again = contentPieces(written)
      // Written again from what was read, it is the same text.
      expect(writeInline(again), JSON.stringify(pieces)).toBe(written)
      // Every formula comes back whole, with the body it was given.
      const bodies = (ps: readonly InlinePiece[]) => ps.flatMap((p) => (p.kind === 'formula' ? [p.body] : []))
      expect(bodies(again), JSON.stringify(pieces)).toEqual(bodies(pieces))
      formulas += bodies(pieces).length
      // And every character that is no space keeps its styles, links and
      // formulas taking highlight by the settling rule.
      const want = styledChars(
        settleHighlight(pieces, (p) => p.kind === 'raw' || p.kind === 'formula').map((p) =>
          p.kind === 'code' ? { ...p, em: codeStyles(p.text.trim(), p.mark, p.em ?? []) } : p,
        ),
      )
      const got = styledChars(again)
      expect(
        got.map((c) => c.ch),
        JSON.stringify(pieces),
      ).toEqual(want.map((c) => c.ch))
      const slips = want.flatMap((c, i) => (c.ch.trim() !== '' && got[i]?.em !== c.em ? [i] : []))
      expect(slips, `${JSON.stringify(pieces)}: the characters whose emphasis moved`).toEqual([])
    }
    expect(formulas).toBeGreaterThan(150)
  })
})

describe('the stored form of a body', () => {
  const POINT = formulaOptionsFor('.')
  const COMMA = formulaOptionsFor(',')

  it('is FX2’s: capitals, `;` between arguments, a point in numbers, spacing as typed, no escape', () => {
    expect(storedInlineBody('sum([[id:a][A]] , 2)', POINT)).toBe('SUM([[id:a][A]] ; 2)')
    expect(storedInlineBody('sum(0,5; 2)', COMMA)).toBe('SUM(0.5; 2)')
    expect(storedInlineBody(`${ZWSP}[[id:a][Left]]*2`, POINT)).toBe('[[id:a][Left]]*2')
    expect(storedInlineBody(`x_${ZWSP}2+if(true,1,0)`, POINT)).toBe('x_2+IF(TRUE;1;0)')
    // A body that does not lex stays as typed.
    expect(storedInlineBody('sum(1, "open', POINT)).toBe('sum(1, "open')
    expect(storedInlineBody('', POINT)).toBe('')
  })

  it('is shown at the workspace’s marks, and stored again as it was', () => {
    expect(shownInlineBody('SUM(0.5; 2)', COMMA)).toBe('SUM(0,5; 2)')
    expect(shownInlineBody('SUM(0.5; 2)', POINT)).toBe('SUM(0.5, 2)')
    expect(shownInlineBody(`${ZWSP}[[id:a][Left]]${ZWSP}*-1`, POINT)).toBe('[[id:a][Left]]*-1')
    const typed: Array<['.' | ',', string]> = [
      ['.', 'sum(1.5, 2.5)*[[id:a][A]]'],
      ['.', 'if([[id:a][A]]>=0.5, "a, b", round(3.14159, 2))'],
      ['.', '{1, 2, 3}'],
      [',', 'sum(1,5; 2,5)*[[id:a][A]]'],
      [',', 'if([[id:a][A]]>=0,5; "a; b"; round(3,14159; 2))'],
      [',', '1,5e-2+,5'],
    ]
    for (const [mark, body] of typed) {
      const options = formulaOptionsFor(mark)
      const stored = storedInlineBody(body, options)
      // Stored twice is stored once, at either mark, and at the file's own.
      expect(storedInlineBody(stored, options), body).toBe(stored)
      expect(storedInlineBody(stored, FILE_FORMULA_OPTIONS), body).toBe(stored)
      const shown = shownInlineBody(stored, options)
      expect(storedInlineBody(shown, options), body).toBe(stored)
      expect(shownInlineBody(storedInlineBody(shown, options), options), body).toBe(shown)
    }
  })
})
