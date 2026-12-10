import { describe, expect, it } from 'vitest'
import { ZWSP } from './org-code.js'
import { blockTitleText, contentPieces, contentToPlainText, labelOf, linkPieces } from './row-text.js'

// A row's text as every surface reads it (E1), the phone's snapshot among
// them (M2): the desktop reads it once, and the phone draws the pieces.

const ANA = 'fd000000-0000-4000-a000-000000000004'

describe('a row’s text, read', () => {
  it('as links, code, web links and attachments, each with its emphasis', () => {
    expect(linkPieces(`See *[[id:${ANA}][Ana]]* run ~pnpm backlog~, /here/ on [[https://example.com][the site]] [[file:assets/a.png][a.png]]`)).toEqual([
      { kind: 'text', text: 'See ', em: [] },
      { kind: 'link', id: ANA, label: 'Ana', em: ['bold'] },
      { kind: 'text', text: ' run ', em: [] },
      { kind: 'code', text: 'pnpm backlog', mark: '~', em: [] },
      { kind: 'text', text: ', ', em: [] },
      { kind: 'text', text: 'here', em: ['italic'] },
      { kind: 'text', text: ' on ', em: [] },
      { kind: 'web', href: 'https://example.com', label: 'the site', em: [] },
      { kind: 'text', text: ' ', em: [] },
      { kind: 'file', path: 'assets/a.png', label: 'a.png', em: [] },
    ])
  })

  it('with a link inside a label read flat, so the outer link is the one pill', () => {
    const inner = `[[id:${ANA}][Ana]]`
    expect(linkPieces(`[[id:fd000000-0000-4000-a000-000000000005][Lunch with ${inner}]]`)).toEqual([
      { kind: 'link', id: 'fd000000-0000-4000-a000-000000000005', label: 'Lunch with Ana', em: [] },
    ])
    expect(contentToPlainText(`Lunch with ${inner}`)).toBe('Lunch with Ana')
  })

  it('as the pieces a writer puts back, each link as written', () => {
    expect(contentPieces(`a [[id:${ANA}][Ana]] ~b~`)).toEqual([
      { kind: 'text', text: 'a ', em: [] },
      { kind: 'raw', text: `[[id:${ANA}][Ana]]`, em: [] },
      { kind: 'text', text: ' ', em: [] },
      { kind: 'code', text: 'b', mark: '~', em: [] },
    ])
  })

  it('as a title: a code block by its first line, a date as its cell shows it, an empty search by its kind', () => {
    expect(blockTitleText({ content: 'echo one\necho two', kind: 'code' })).toBe('echo one')
    expect(blockTitleText({ content: '<2026-10-08 Thu>', kind: null })).toBe('Thursday, 8 October')
    expect(blockTitleText({ content: '', kind: 'search' })).toBe('Untitled search')
    expect(blockTitleText({ content: `With *[[id:${ANA}][Ana]]*`, kind: null })).toBe('With Ana')
  })

  it('as a label: a formula by its name, or by its text after the = when it has none', () => {
    const upper = (t: string) => t.toUpperCase()
    expect(labelOf('Rent =800', 'formula', upper)).toBe('RENT')
    expect(labelOf(`*Total* =${ZWSP}SUM(ABOVE)`, 'formula', (t) => t)).toBe('*Total*')
    expect(labelOf('=sum(above)', 'formula', upper)).toBe('SUM(ABOVE)')
    expect(labelOf('=SUM(12;12)', 'formula', (t) => t)).toBe('SUM(12;12)')
    expect(labelOf('= 1+2', 'formula', (t) => t)).toBe('1+2')
    // A formula with nothing after its = yet keeps its text.
    expect(labelOf('=', 'formula', (t) => t)).toBe('=')
    expect(labelOf('Rent =800', null, upper)).toBe('RENT =800')
    expect(labelOf('=800', null, (t) => t)).toBe('=800')
    expect(labelOf('echo one\necho two', 'code', upper)).toBe('echo one')
    expect(blockTitleText({ content: `Yearly =[[id:${ANA}][Monthly]]*12`, kind: 'formula' })).toBe('Yearly')
    expect(blockTitleText({ content: `=${ZWSP}IF([[id:${ANA}][Status]]="done";1;0)`, kind: 'formula' })).toBe('IF(Status="done";1;0)')
    expect(blockTitleText({ content: `=SUM([[id:${ANA}][Groceries]])`, kind: 'formula' })).toBe('SUM(Groceries)')
  })
})
