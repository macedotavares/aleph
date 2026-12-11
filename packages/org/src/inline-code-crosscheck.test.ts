// Inline code is read by Org's own rule (C2, docs/plans/code-and-type.md).
//
// `uniorg-parse` ports org-element's object parser, so it is the oracle for
// where `~code~` and `=verbatim=` begin and end in a heading, and for what
// the writer's zero-width spaces do there. The strings hold no other markup
// (`*`, `/`, `_`, `+`) and no backticks, which only Aleph reads as code.

import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import uniorgParse from 'uniorg-parse'
import { present, readInline, writeInline, type InlinePiece } from '@aleph/shared'

const Z = '​'

/** What uniorg reads in a heading's title, as text and code pieces. */
function viaUniorg(title: string): Array<{ kind: 'text' | 'code'; text: string }> {
  const ast = unified().use(uniorgParse).parse(`* ${title}\n`) as unknown as { children: Array<{ children: Array<Record<string, unknown>> }> }
  const headline = present(present(ast.children[0]).children[0])
  const out: Array<{ kind: 'text' | 'code'; text: string }> = []
  for (const node of (headline['children'] as Array<Record<string, unknown>> | undefined) ?? []) {
    const kind = node['type'] === 'code' || node['type'] === 'verbatim' ? 'code' : 'text'
    const text = ((node['value'] as string | undefined) ?? '').replaceAll(Z, '')
    const last = out[out.length - 1]
    if (kind === 'text' && last?.kind === 'text') last.text += text
    else if (text !== '' || kind === 'code') out.push({ kind, text })
  }
  return out
}

const ours = (title: string) => readInline(title).map((p) => ({ kind: p.kind, text: p.text }))

const CASES = [
  'run ~npm install~ now',
  '=verbatim=.',
  'a~b~c',
  '~ a~',
  '~a ~',
  'about ~5 minutes',
  'x = 1 = y',
  'x=1 and y=2',
  '~a~b~ c',
  '~cd ~/x~',
  `foo${Z}~bar~${Z}s`,
  `~${Z}a~`,
  '(~a~)',
  '"~a~"',
  '-~a~-',
  '~a~.',
  '~a~,b',
  '~a~ ~b~',
  '~a=b~ =c~d=',
  '~~a~~',
  '==',
  '~x~',
]

describe('inline code, read as Org reads it', () => {
  it('agrees with uniorg on the cases', () => {
    for (const title of CASES) expect(ours(title), title).toEqual(viaUniorg(title))
  })

  it('agrees with uniorg on random titles', () => {
    const alphabet = ['a', 'b', ' ', '~', '=', '-', '.', '(', ')', '"', ',', '!', Z]
    let seed = 11
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31
      return seed % n
    }
    let compared = 0
    for (let run = 0; run < 4000; run++) {
      // A title starts and ends with a letter: Org trims a heading's spaces.
      const middle = Array.from({ length: rand(14) }, () => alphabet[rand(alphabet.length)]).join('')
      const title = `a${middle}b`
      // uniorg backs off one character before a marker and matches its
      // regex there with `^` able to match mid-line, so in `)==b=)` it reads
      // the first `=` as a marker after nothing. Emacs's `^` matches only at
      // a line's start, and Emacs reads it as text, as Aleph does.
      if (/[~=][~=]/u.test(title)) continue
      compared++
      expect(ours(title), JSON.stringify(title)).toEqual(viaUniorg(title))
    }
    expect(compared).toBeGreaterThan(2000)
  })

  it('reads what the writer wrote the way the writer meant it, in Emacs too', () => {
    const cases: Array<Array<Extract<InlinePiece, { kind: 'text' | 'code' }>>> = [
      [{ kind: 'text', text: 'foo' }, { kind: 'code', text: 'bar', mark: '~' }, { kind: 'text', text: 's' }],
      [{ kind: 'text', text: 'a ' }, { kind: 'code', text: 'a~ b', mark: '~' }],
      [{ kind: 'text', text: 'a ' }, { kind: 'code', text: 'b~~(', mark: '~' }],
      [{ kind: 'text', text: 'a ~y~ z' }],
      [{ kind: 'text', text: 'a ' }, { kind: 'code', text: 'x', mark: '~' }, { kind: 'code', text: 'y', mark: '=' }],
    ]
    for (const pieces of cases) {
      const title = writeInline(pieces)
      const meant = pieces.map((p) => ({ kind: p.kind, text: p.text }))
      expect(viaUniorg(title), JSON.stringify(title)).toEqual(meant)
    }
  })
})
