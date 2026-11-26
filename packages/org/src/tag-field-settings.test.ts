import { describe, expect, it } from 'vitest'
import { parse } from './parse.js'
import { formatInverseFor, formatPartOfFor, parseInverseFor, parsePartOfFor } from './tag-field-settings.js'

// A field's heading and part-of switch per tag (docs/plans/inverse-by-tag.md):
// `:INVERSE_FOR:` and `:PART_OF_FOR:` on the definition, read as Emacs's
// `split-string-and-unquote` reads them, written back as read.
describe('a field’s settings per tag', () => {
  it('reads a tag and its heading, an accented tag, a heading with a space, an empty one for none', () => {
    expect(parseInverseFor('#reunião "Reuniões de equipa" #ideia ""')).toEqual([
      { tag: 'reunião', name: 'Reuniões de equipa' },
      { tag: 'ideia', name: '' },
    ])
    expect(parsePartOfFor('#reunião nil #iniciativa t #x maybe')).toEqual([
      { tag: 'reunião', partOf: false },
      { tag: 'iniciativa', partOf: true },
    ])
    // A word with no tag before it, or a tag with nothing after, is skipped.
    expect(parseInverseFor('stray #a "A" #b')).toEqual([{ tag: 'a', name: 'A' }])
  })

  it('writes what it reads, a quote and a backslash escaped', () => {
    const entries = [{ tag: 'reunião', name: 'Reuniões "de" equipa' }, { tag: 'a\\b', name: '' }]
    expect(parseInverseFor(formatInverseFor(entries))).toEqual(entries)
    expect(formatPartOfFor([{ tag: 'reunião', partOf: false }])).toBe('#reunião nil')
  })

  it('is read off a definition’s drawer, beside its own heading and switch', () => {
    const [, def] = parse(`* Properties
** projecto
:PROPERTIES:
:ID: 11111111-0000-4000-a000-000000000001
:TYPE: free
:VALUES: nodes
:INVERSE: Iniciativas
:PART_OF: t
:INVERSE_FOR: #reunião "Reuniões"
:PART_OF_FOR: #reunião nil
:END:
`, 'UTC')
    expect(def).toMatchObject({
      propInverse: 'Iniciativas',
      propPartOf: true,
      propInverseFor: [{ tag: 'reunião', name: 'Reuniões' }],
      propPartOfFor: [{ tag: 'reunião', partOf: false }],
    })
  })
})
