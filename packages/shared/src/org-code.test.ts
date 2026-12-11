import { describe, expect, it } from 'vitest'
import { escapeCodeBody, findCodeSpans, readInline, type InlinePiece } from './org-code.js'
import { codeMarkFor } from './org-inline.js'
import { plainInline, writeInline } from './org-inline.js'
import { present } from './present.js'

const Z = '​'
const LINK = '[[id:x][y]]'

/** What the file's reader makes of a heading: links first, then code between them. */
function readBack(s: string): InlinePiece[] {
  const out: InlinePiece[] = []
  let at = 0
  for (;;) {
    const next = s.indexOf(LINK, at)
    const end = next < 0 ? s.length : next
    out.push(...readInline(s, at, end))
    if (next < 0) break
    out.push({ kind: 'raw', text: LINK })
    at = next + LINK.length
  }
  return out
}

describe('reading inline code', () => {
  it('follows Org: a marker at a word start, no space inside, a closing marker at a word end', () => {
    expect(readInline('run ~npm install~ now')).toEqual([
      { kind: 'text', text: 'run ' },
      { kind: 'code', text: 'npm install', mark: '~' },
      { kind: 'text', text: ' now' },
    ])
    expect(readInline('=verbatim=.')).toEqual([
      { kind: 'code', text: 'verbatim', mark: '=' },
      { kind: 'text', text: '.' },
    ])
    // Not code: inside a word, a space inside a marker, no closing marker.
    for (const s of ['a~b~c', 'x = 1 = y', '~ a~', '~a ~', 'about ~5 minutes', 'x=1 and y=2', '~~']) {
      expect(readInline(s), s).toEqual([{ kind: 'text', text: s }])
    }
  })

  it('takes the first closing marker that ends a word', () => {
    expect(readInline('~a~b~ c')).toEqual([
      { kind: 'code', text: 'a~b', mark: '~' },
      { kind: 'text', text: ' c' },
    ])
    expect(readInline('~cd ~/x~')).toEqual([{ kind: 'code', text: 'cd ~/x', mark: '~' }])
  })

  it('counts a zero-width space as a space, and drops it', () => {
    expect(readInline(`foo${Z}~bar~${Z}s`)).toEqual([
      { kind: 'text', text: 'foo' },
      { kind: 'code', text: 'bar', mark: '~' },
      { kind: 'text', text: 's' },
    ])
    expect(readInline(`~${Z}a~`)).toEqual([{ kind: 'text', text: '~a~' }])
  })

  it('reads a pair of backticks as code, anywhere', () => {
    expect(readInline('one `code` and foo`bar`s')).toEqual([
      { kind: 'text', text: 'one ' },
      { kind: 'code', text: 'code', mark: '~' },
      { kind: 'text', text: ' and foo' },
      { kind: 'code', text: 'bar', mark: '~' },
      { kind: 'text', text: 's' },
    ])
    for (const s of ['``', '` a`', "it`s", 'a ` b ` c']) {
      expect(readInline(s), s).toEqual([{ kind: 'text', text: s }])
    }
  })

  it('reads only between `from` and `to`, with the characters around as context', () => {
    // After a link (`]`) a marker starts no code, as in Org.
    expect(findCodeSpans(`${LINK}~a~`, LINK.length)).toEqual([])
    expect(findCodeSpans(`${LINK} ~a~`, LINK.length)).toEqual([{ start: 12, end: 15, mark: '~' }])
    // Before a link (`[`) a closing marker ends a word.
    expect(findCodeSpans(`~a~${LINK}`, 0, 3)).toEqual([{ start: 0, end: 3, mark: '~' }])
  })

  it('gives plain text for labels and search', () => {
    expect(plainInline('Run ~npm install~ then =x=')).toBe('Run npm install then x')
  })
})

describe('writing inline code', () => {
  it('writes code as ~code~ and keeps =verbatim=', () => {
    expect(writeInline([
      { kind: 'text', text: 'run ' },
      { kind: 'code', text: 'npm install', mark: '~' },
      { kind: 'text', text: ' now ' },
      { kind: 'code', text: 'x', mark: '=' },
    ])).toBe('run ~npm install~ now =x=')
  })

  it('escapes with a zero-width space where Org would read it otherwise', () => {
    // Beside a letter.
    expect(writeInline([{ kind: 'text', text: 'foo' }, { kind: 'code', text: 'bar', mark: '~' }, { kind: 'text', text: 's' }]))
      .toBe(`foo${Z}~bar~${Z}s`)
    // Two spans side by side.
    expect(writeInline([{ kind: 'code', text: 'a', mark: '~' }, { kind: 'code', text: 'b', mark: '~' }])).toBe(`~a~${Z}~b~`)
    // A marker inside that would end it early.
    expect(writeInline([{ kind: 'code', text: 'a~ b', mark: '~' }])).toBe(`~a${Z}~ b~`)
    // A link's brackets inside code.
    expect(writeInline([{ kind: 'code', text: '[[id:q][r]]', mark: '~' }])).toBe(`~[${Z}[id:q][r]]~`)
    // Text that would read as code.
    expect(writeInline([{ kind: 'text', text: 'x ~y~ z' }])).toBe(`x ~${Z}y~ z`)
    expect(writeInline([{ kind: 'text', text: 'about ~5 minutes' }])).toBe('about ~5 minutes')
    // After a link, before a link.
    expect(writeInline([{ kind: 'raw', text: LINK }, { kind: 'code', text: 'a', mark: '~' }, { kind: 'raw', text: LINK }]))
      .toBe(`${LINK}${Z}~a~${LINK}`)
  })

  it('parts { and = in code, so code never holds a live formula (FX5 2.4)', () => {
    expect(escapeCodeBody('{=1+2}', '~')).toBe(`{${Z}=1+2}`)
    const written = writeInline([{ kind: 'text', text: 'type ' }, { kind: 'code', text: '{=SUM(1;2)}', mark: '~' }])
    expect(written).toBe(`type ~{${Z}=SUM(1;2)}~`)
    expect(readInline(written)).toEqual([
      { kind: 'text', text: 'type ' },
      { kind: 'code', text: '{=SUM(1;2)}', mark: '~' },
    ])
    // Verbatim, whose own marker is the `=`: the space keeps it from closing there too.
    expect(readInline(writeInline([{ kind: 'code', text: 'a {=1} b', mark: '=' }]))).toEqual([{ kind: 'code', text: 'a {=1} b', mark: '=' }])
  })

  it('moves the spaces at a span’s edges outside it, and drops an empty span', () => {
    expect(writeInline([{ kind: 'text', text: 'a' }, { kind: 'code', text: ' b ', mark: '~' }, { kind: 'text', text: 'c' }]))
      .toBe('a ~b~ c')
    expect(writeInline([{ kind: 'text', text: 'a' }, { kind: 'code', text: ' ', mark: '~' }, { kind: 'text', text: 'c' }]))
      .toBe('a c')
  })

  it('reads back what it wrote, for any pieces', () => {
    const alphabet = ['a', 'b', ' ', '~', '=', '`', '[', ']', '-', '.', '(', ')', '"', 's', Z]
    let seed = 7
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31
      return seed % n
    }
    const word = (max: number) => Array.from({ length: 1 + rand(max) }, () => alphabet[rand(alphabet.length)]).join('')
    for (let run = 0; run < 4000; run++) {
      const pieces: InlinePiece[] = Array.from({ length: 1 + rand(5) }, (): InlinePiece => {
        const k = rand(5)
        if (k < 2) return { kind: 'text', text: word(6) }
        if (k < 4) return { kind: 'code', text: word(5), mark: rand(3) === 0 ? '=' : '~' }
        return { kind: 'raw', text: LINK }
      })
      const written = writeInline(pieces)
      // The pieces the writer meant: its own normalization, then merged.
      const expected = readBack(writeInline(pieces))
      const intended: InlinePiece[] = []
      for (const p of pieces) {
        if (p.kind === 'raw' || p.kind === 'formula') { intended.push(p); continue }
        const t = p.text.replaceAll(Z, '')
        if (p.kind === 'text') { if (t) intended.push({ kind: 'text', text: t }); continue }
        const lead = present(/^\s*/u.exec(t))[0]
        const body = t.slice(lead.length).replace(/\s+$/u, '')
        if (lead) intended.push({ kind: 'text', text: lead })
        if (body) intended.push({ kind: 'code', text: body, mark: codeMarkFor(body, p.mark) })
        const trail = t.slice(lead.length + body.length)
        if (trail) intended.push({ kind: 'text', text: trail })
      }
      const merged: InlinePiece[] = []
      for (const p of intended) {
        const last = merged[merged.length - 1]
        if (p.kind === 'text' && last?.kind === 'text') last.text += p.text
        else merged.push({ ...p })
      }
      expect(expected, JSON.stringify({ pieces, written })).toEqual(merged)
    }
  })
})
