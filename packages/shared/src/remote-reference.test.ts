// The reference to another person's published node (docs/plans/n5-remote-nodes.md):
// its forms, and what its author can't do with a text of theirs. Every name,
// handle and text is invented.

import { describe, expect, it } from 'vitest'
import { inlineFormulaSpans, linkSpans } from './link-spans.js'
import { formatOrgWebLink } from './org-web-link.js'
import { NAME_MOST, ROW_TEXT_MOST } from './remote-limits.js'
import {
  parsePageAddress,
  parseReferenceAddress,
  parseRemoteRowId,
  parseTypedReference,
  referenceAddress,
  referencesIn,
  remoteContent,
  remoteName,
  remoteRowId,
  remoteText,
  soleReference,
  withReferenceAddress,
  withReferenceName,
} from './remote-reference.js'
import { contentToPlainText, linkPieces } from './row-text.js'
import { timeRatio } from './test-timing.js'
import type { RemoteReference } from './types/remote.js'

const KEY = 'a'.repeat(64)
const OTHER_KEY = 'b'.repeat(64)
const ID = '0190b7a2-4c1e-7d3a-9f10-2b6c8e1d5a44'
const REFERENCE: RemoteReference = { domain: 'pub.alephweb.org', author: KEY, id: ID }
const ADDRESS = `https://pub.alephweb.org/@${KEY}/${ID}`
const PAGE = `https://pub.alephweb.org/@ana/${ID}`
/** A right-to-left override and the isolates, which turn the reading direction over. */
const OVERRIDES = '\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069'

const codePoints = (text: string): number => Array.from(text).length
const link = (label: string): string => formatOrgWebLink(ADDRESS, label)

describe('a reference address', () => {
  it('is the instance, the key and the id, over https', () => {
    expect(referenceAddress(REFERENCE)).toBe(ADDRESS)
    expect(parseReferenceAddress(ADDRESS)).toEqual(REFERENCE)
  })

  it('is over http on this computer alone', () => {
    const local = { ...REFERENCE, domain: 'localhost:4400' }
    expect(referenceAddress(local)).toBe(`http://localhost:4400/@${KEY}/${ID}`)
    expect(parseReferenceAddress(referenceAddress(local))).toEqual(local)
  })

  it('ignores a query and a fragment', () => {
    expect(parseReferenceAddress(`${ADDRESS}?from=2#top`)).toEqual(REFERENCE)
  })

  it.each([
    ['a third path segment', `${ADDRESS}/more`],
    ['a trailing slash', `${ADDRESS}/`],
    ['no id', `https://pub.alephweb.org/@${KEY}`],
    ['a key in capitals', `https://pub.alephweb.org/@${'A'.repeat(64)}/${ID}`],
    ['a handle', PAGE],
    ['a user before the host', `https://ana@pub.alephweb.org/@${KEY}/${ID}`],
    ['another scheme', `file://pub.alephweb.org/@${KEY}/${ID}`],
    ['a line break', `${ADDRESS}\n`],
    ['an id that is a step in a path', `https://pub.alephweb.org/@${KEY}/..`],
    ['no address', 'Reading list'],
  ])('is not one with %s', (_name, text) => {
    expect(parseReferenceAddress(text)).toBeNull()
  })
})

describe('a page address', () => {
  it('is read as its instance, handle and id', () => {
    expect(parsePageAddress(PAGE)).toEqual({ domain: 'pub.alephweb.org', handle: 'ana', id: ID })
  })

  it('reads the same with a query and a fragment', () => {
    expect(parsePageAddress(`${PAGE}?from=2#top`)).toEqual(parsePageAddress(PAGE))
  })

  it('refuses a handle of 64 hex characters, which is a key', () => {
    expect(parsePageAddress(ADDRESS)).toBeNull()
  })

  it('refuses a third path segment and a handle that breaks the rules', () => {
    expect(parsePageAddress(`${PAGE}/more`)).toBeNull()
    expect(parsePageAddress(`https://pub.alephweb.org/@ana--lima/${ID}`)).toBeNull()
  })
})

describe('the typed form', () => {
  it('is a handle, a domain and an id', () => {
    expect(parseTypedReference(`@ana@pub.alephweb.org/${ID}`)).toEqual({ domain: 'pub.alephweb.org', handle: 'ana', id: ID })
    expect(parseTypedReference(`@ana@localhost:4400/${ID}`)).toEqual({ domain: 'localhost:4400', handle: 'ana', id: ID })
  })

  it('writes the port a scheme has on its own as none', () => {
    expect(parseTypedReference(`@ana@pub.alephweb.org:443/${ID}`)?.domain).toBe('pub.alephweb.org')
  })

  it.each([
    '@ana@pub.alephweb.org',
    `ana@pub.alephweb.org/${ID}`,
    `@ana@Pub.alephweb.org/${ID}`,
    `@ana@pub.alephweb.org/${ID}/more`,
    `@ana@pub.alephweb.org/${ID}?x=1`,
    `@ana@pub.alephweb.org#x/${ID}`,
    `@a@pub.alephweb.org/${ID}`,
    `@ana@pub.alephweb.org:70000/${ID}`,
    `@ana@pub.alephweb.org/${ID} and more`,
  ])('refuses %s', (text) => {
    expect(parseTypedReference(text)).toBeNull()
  })
})

describe('a row that is the node', () => {
  it('is one web link to a reference address, as the file writes it', () => {
    expect(soleReference(link('Reading list'))).toEqual(REFERENCE)
    expect(soleReference(`${link('Reading list')} `)).toEqual(REFERENCE)
    expect(soleReference(formatOrgWebLink(ADDRESS, ADDRESS))).toEqual(REFERENCE)
  })

  it('keeps a label holding brackets', () => {
    const content = link('Books [2026] ]] and [[more]')
    expect(soleReference(content)).toEqual(REFERENCE)
    expect(linkPieces(content)).toEqual([{ kind: 'web', href: ADDRESS, label: 'Books [2026] ]] and [[more]', em: [] }])
  })

  it.each([
    ['a word beside the link', `${link('Reading list')} now`],
    ['a second link', `${link('a')} ${link('b')}`],
    ['a page address', formatOrgWebLink(PAGE, 'Reading list')],
    ['a bare address', ADDRESS],
    ['a link to a node of your own', `[[id:${ID}][Reading list]]`],
    ['plain text', 'Reading list'],
  ])('is not one with %s', (_name, content) => {
    expect(soleReference(content)).toBeNull()
  })
})

describe('the id of a row drawn for a node', () => {
  it('holds the reference and gives it back', () => {
    const id = remoteRowId({ domain: 'localhost:4400', author: KEY, id: 'a:b.c' })
    expect(id).toBe(`remote:localhost:4400/${KEY}/a:b.c`)
    expect(parseRemoteRowId(id)).toEqual({ domain: 'localhost:4400', author: KEY, id: 'a:b.c' })
  })

  it('reads no other id', () => {
    expect(parseRemoteRowId(ID)).toBeNull()
    expect(parseRemoteRowId(`remote:pub.alephweb.org/${KEY}`)).toBeNull()
    expect(parseRemoteRowId(`remote:pub.alephweb.org/short/${ID}`)).toBeNull()
  })
})

describe('the link of a pasted address', () => {
  it('points at the reference and takes the name when its label was the address', () => {
    expect(withReferenceAddress(`See [[${PAGE}]] today`, PAGE, REFERENCE, 'Reading list')).toBe(`See ${link('Reading list')} today`)
    expect(withReferenceAddress(`[[${PAGE}][${PAGE}]]`, PAGE, REFERENCE, 'Reading list')).toBe(link('Reading list'))
  })

  it('keeps a label the reader set over selected text', () => {
    expect(withReferenceAddress(`[[${PAGE}][Ana’s list]]`, PAGE, REFERENCE, 'Reading list')).toBe(link('Ana’s list'))
  })

  it('takes an address typed bare', () => {
    expect(withReferenceAddress(`See ${PAGE}. Then rest`, PAGE, REFERENCE, 'Reading list')).toBe(`See ${link('Reading list')}. Then rest`)
  })

  it('leaves other links, code, formulas and labels as they are', () => {
    const content = `~${PAGE}~ {=LEN([[${PAGE}]])} [[id:${ID}][${PAGE}]] [[https://example.org][x]]`
    expect(withReferenceAddress(content, PAGE, REFERENCE, 'Reading list')).toBe(content)
  })
})

describe('Update name', () => {
  it('writes the new name on each link to that reference, and no other', () => {
    const elsewhere = formatOrgWebLink(referenceAddress({ ...REFERENCE, author: OTHER_KEY }), 'Old')
    const content = `${link('Old')} and ${elsewhere} and [[${PAGE}][Old]]`
    expect(withReferenceName(content, REFERENCE, 'Books of 2026')).toBe(`${link('Books of 2026')} and ${elsewhere} and [[${PAGE}][Old]]`)
  })

  it('names an address typed bare', () => {
    expect(withReferenceName(ADDRESS, REFERENCE, 'Books of 2026')).toBe(link('Books of 2026'))
  })
})

describe('the references in a row', () => {
  const link = (name: string) => formatOrgWebLink(ADDRESS, name)
  const other: RemoteReference = { domain: 'other.example', author: OTHER_KEY, id: ID }

  it('lists each reference once, in the order written, a bare address with them', () => {
    const content = `${link('Reading list')}, ${formatOrgWebLink(referenceAddress(other), 'Bea’s notes')} and ${ADDRESS} again`
    expect(referencesIn(content)).toEqual([REFERENCE, other])
  })

  it('lists none for a page address, a web link of another kind or a text with no link', () => {
    expect(referencesIn(`[[${PAGE}][Ana’s list]] and [[https://example.com/@ana][elsewhere]]`)).toEqual([])
    expect(referencesIn('a reading list for the summer')).toEqual([])
  })

  it('leaves out a reference inside a formula', () => {
    expect(referencesIn(`{=LEN("${ADDRESS}")}`)).toEqual([])
  })
})

describe("a text of another person's", () => {
  it('is one line with nothing that hides or turns it over', () => {
    expect(remoteText('one\r\ntwo\nthree\u2028four\u0085five', 100)).toBe('one two three four five')
    expect(remoteText(`a\u0000b\u001bc${OVERRIDES}d`, 100)).toBe('abcd')
    expect(remoteText('Ana\tBea', 100)).toBe('Ana Bea')
  })

  it('is cut by characters, with … after a cut alone', () => {
    expect(remoteText('📚📚📚', 3)).toBe('📚📚📚')
    expect(remoteText('📚📚📚📚', 3)).toBe('📚📚📚…')
  })

  it('cuts a name of a million characters to 200', () => {
    const name = remoteName('a'.repeat(1_000_000))
    expect(name).toBe(`${'a'.repeat(NAME_MOST)}…`)
  })

  it('gives a name as plain words, with its links and markup reduced', () => {
    expect(remoteName(`  *Books* of [[id:${ID}][the year]] [[file:/etc/hosts][x]] [[https://example.org][site]]  `)).toBe('Books of the year x site')
  })

  it('keeps a name holding what could end a link on one line, as one link', () => {
    const hostile = `List\n* Heading ]] "quoted" } \u202eevil\u202c [[file:/etc/hosts][x]]`
    const name = remoteName(hostile)
    const written = formatOrgWebLink(ADDRESS, name)
    expect(written).not.toContain('\n')
    expect(written).not.toContain('\u202e')
    expect(linkPieces(written)).toEqual([{ kind: 'web', href: ADDRESS, label: name, em: [] }])
    expect(linkSpans(written)).toEqual([[0, written.length]])
    expect(name).toBe('List * Heading ]] "quoted" } evil x')
  })
})

/** `content` as another person's text made safe, with no cut. */
const safe = (content: string): string => remoteContent(content, REFERENCE.domain, KEY, ROW_TEXT_MOST).content

/** What a text made safe still holds that it may not: a formula, a link other than a web link, a line break or an override. */
function harmsIn(out: string): string[] {
  const harms = inlineFormulaSpans(out).map(() => 'a formula')
  for (const piece of linkPieces(out)) {
    if (piece.kind === 'web' && !/^https?:\/\//u.test(piece.href)) harms.push(`a link to ${piece.href}`)
    else if (piece.kind !== 'web' && piece.kind !== 'text' && piece.kind !== 'code') harms.push(`a ${piece.kind}`)
  }
  if (/[\n\r\u202a-\u202e\u2066-\u2069]/u.test(out)) harms.push('a line break or an override')
  return harms
}

describe('text that can start nothing', () => {
  it('has no formula, no file link, no aleph link and one reference', () => {
    const out = safe(`{=SUM(1,2)} [[file:/etc/hosts][x]] [[aleph://node/1][y]] [[id:${ID}][z]]`)
    expect(harmsIn(out)).toEqual([])
    expect(out).not.toContain('file:')
    expect(out).not.toContain('aleph://')
    expect(out).toContain('{\u2060=SUM(1,2)}')
    expect(linkPieces(out).filter((p) => p.kind === 'web')).toEqual([{ kind: 'web', href: ADDRESS, label: 'z', em: [] }])
    expect(contentToPlainText(out)).toBe('{\u2060=SUM(1,2)} x y z')
  })

  it('keeps a web link and a reference to a third person’s node', () => {
    const third = formatOrgWebLink(referenceAddress({ ...REFERENCE, author: OTHER_KEY }), 'Bea’s shelf')
    const content = `[[https://example.org/a][site]] and ${third}`
    expect(safe(content)).toBe(content)
  })

  it.each([
    ['a link with no label', '[[aleph://node/1]]'],
    ['a link to a file with no label', '[[file:/etc/hosts]]'],
    ['a link inside brackets', '[[x][[[file:/etc/hosts][y]]]]'],
    ['a bracket before a link that becomes words', `[[[mailto:a@b.example][[\u200b[file:/etc/hosts][x]\u200b]]]`],
    ['words that hold a link’s syntax', `[[mailto:a][see [\u200b[file:/x][y]\u200b] here]]`],
    ['a control character inside a link', '[[fi\u0001le:/etc/hosts][x]]'],
    ['a control character inside a formula', '{\u0001=SUM(1,2)}'],
    ['a formula split around a link', '{[[mailto:a][=1+1]]}'],
    ['a formula in a web link’s label', '[[https://example.org][{=1+1}]]'],
    ['a formula holding a link', `{=LEN([[id:${ID}][{=1}]])}`],
    ['a link never closed', '[[file:/etc/hosts][x'],
    ['a capitalised scheme', '[[HTTPS://example.org][x]]'],
    ['a javascript address', '[[javascript:alert(1)][x]]'],
    ['a placement by reference', `[[ref:${ID}][x]]`],
    ['an id that is no id', '[[id:../x][y]]'],
  ])('is harmless with %s', (_name, content) => {
    expect(harmsIn(safe(content))).toEqual([])
  })

  it('is harmless with any run of the pieces an author could write', () => {
    const PIECES = [
      '[[',
      ']]',
      '][',
      '[',
      ']',
      '{',
      '=',
      '}',
      '{=',
      'id:',
      'file:',
      'aleph://',
      'https://e.example',
      ID,
      ' ',
      '"',
      '~',
      '*',
      '\u200b',
      '\u202e',
      '\n',
      'x',
    ]
    let seed = 1
    const next = (most: number): number => {
      seed = (seed * 48_271) % 2_147_483_647
      return seed % most
    }
    for (let run = 0; run < 3_000; run++) {
      const content = Array.from({ length: 1 + next(16) }, () => PIECES[next(PIECES.length)]).join('')
      expect(harmsIn(safe(content)), JSON.stringify(content)).toEqual([])
    }
  })

  it('takes time in proportion to the text’s length', () => {
    const repeated = (unit: string) => (length: number) => unit.repeat(Math.ceil(length / unit.length))
    for (const unit of ['[', '[[', '[[a', '[[a][', '[[id:a][', '[[id:a][b]]', '{=']) {
      const make = repeated(unit)
      expect(timeRatio(safe, make(16 * 1024), make(128 * 1024)), unit).toBeLessThan(20)
    }
  })
})

describe('the cut of a row’s text', () => {
  const cut = (content: string, most: number) => remoteContent(content, REFERENCE.domain, KEY, most)

  it('says nothing of a text that fits', () => {
    expect(cut('Reading list', 12)).toEqual({ content: 'Reading list' })
  })

  it('cuts words by characters and says so', () => {
    expect(cut('📚📚📚📚', 3)).toEqual({ content: '📚📚📚…', cut: true })
  })

  it('takes a link whole or leaves it out', () => {
    const web = '[[https://example.org][site]]'
    expect(cut(`ab ${web} cd`, 3 + web.length)).toEqual({ content: `ab ${web}…`, cut: true })
    expect(cut(`ab ${web} cd`, 10)).toEqual({ content: 'ab …', cut: true })
  })

  it('holds a long text to the row’s limit', () => {
    const { content } = cut('word '.repeat(5_000), ROW_TEXT_MOST)
    expect(codePoints(content)).toBe(ROW_TEXT_MOST + 1)
  })
})
