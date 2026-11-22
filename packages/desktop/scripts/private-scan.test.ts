import { describe, expect, it } from 'vitest'
import { parse } from '@aleph/org'
import { buildMatcher, collectNames, employerTerms, ownerNames } from './private-scan.js'

const org = `* Root
:PROPERTIES:
:ID: 00000000-0000-4000-8000-000000000001
:END:
** Ada Marlowe  :pessoa:
:PROPERTIES:
:ID: 00000000-0000-4000-8000-000000000002
:ALIASES: "Addie Marlowe"
:END:
** Bo  :pessoa:
:PROPERTIES:
:ID: 00000000-0000-4000-8000-000000000003
:END:
** Quillon Works  :empresa:
:PROPERTIES:
:ID: 00000000-0000-4000-8000-000000000004
:END:
** Tidepool  :livro:
:PROPERTIES:
:ID: 00000000-0000-4000-8000-000000000005
:END:
`

describe('private-scan', () => {
  it('collects names and other names of the tagged nodes, 4 characters or longer', () => {
    const names = collectNames(parse(org, 'UTC'), ['pessoa', 'empresa'])
    expect(names).toEqual(expect.arrayContaining(['Ada Marlowe', 'Addie Marlowe', 'Quillon Works']))
    expect(names).not.toContain('Bo')
    expect(names).not.toContain('Tidepool')
  })

  it('--tags narrows the list', () => {
    expect(collectNames(parse(org, 'UTC'), ['empresa'])).toEqual(['Quillon Works'])
  })

  it('finds whole words in any case, with file lines', () => {
    const m = buildMatcher([{ label: 'Ada Marlowe', text: 'Ada Marlowe' }])
    const hits = m.find('first\nmet ADA marlowe today\nAda Marlowes\nxAda Marlowe')
    expect(hits.map((h) => [h.line, h.label])).toEqual([[2, 'Ada Marlowe']])
  })

  it('reads the employer from addresses that are not the owner, GitHub or Claude', () => {
    const terms = employerTerms([
      'macedotavares@gmail.com',
      '12345+macedotavares@users.noreply.github.com',
      'noreply@anthropic.com',
      'pat@quillonworks.example',
    ])
    expect(terms).toEqual([
      { label: 'employer domain', text: 'quillonworks.example' },
      { label: 'employer name', text: 'quillonworks' },
    ])
    const m = buildMatcher(terms)
    expect(m.find('mail pat@quillonworks.example').map((h) => h.label)).toEqual(['employer domain'])
    expect(m.find('Quillonworks Ltd').map((h) => h.label)).toEqual(['employer name'])
  })

  it('leaves the owner out, whole name and each word', () => {
    const owner = ownerNames([
      { name: 'Ada Marlowe', address: 'macedotavares@gmail.com' },
      { name: 'Pat Other', address: 'pat@quillonworks.example' },
    ])
    expect([...owner].sort()).toEqual(['ada', 'ada marlowe', 'marlowe'])
  })

  it('finds no employer when every address is the owner or a tool', () => {
    expect(employerTerms(['macedotavares@gmail.com', 'noreply@anthropic.com'])).toEqual([])
  })
})
