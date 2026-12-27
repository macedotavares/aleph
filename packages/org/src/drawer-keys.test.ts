// Drawer keys written and read back (test audit O4): each key a save writes
// is read by the load into the field that holds it, so a save that drops a
// key or a load that misreads one fails here. The cases build a block, a
// field and a tag with every key set, serialize them, parse the text and
// compare.

import { describe, expect, it } from 'vitest'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData, type SerializeData } from './serialize-types.js'
import { PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID } from './types.js'

const ZONE = 'UTC'
const parse = (text: string) => parseIn(text, ZONE)
const AT = Date.UTC(2026, 10, 24, 9, 0)

const ROW = 'dd000000-0000-4000-a000-000000000001'
const PLACE = 'dd000000-0000-4000-a000-000000000002'
const FIELD = 'dd000000-0000-4000-a000-000000000003'
const TAG = 'dd000000-0000-4000-a000-000000000004'
const CONTAINER = 'dd000000-0000-4000-a000-000000000005'

function base(): SerializeData {
  const data = emptySerializeData(ZONE)
  data.blocks.set(ROOT_BLOCK_ID, ['Root', AT])
  return data
}

/** The parsed block with `id`, from a file's text. */
function read(text: string, id: string) {
  const block = parse(text).find((b) => b.id === id)
  if (block === undefined) throw new Error(`no block ${id} in\n${text}`)
  return block
}

describe('the drawer keys of a block', () => {
  function rowText(): string {
    const data = base()
    data.blocks.set(ROW, ['A row', AT])
    data.children.set(ROOT_BLOCK_ID, [ROW])
    data.looks = new Map([[ROW, { icon: '🧭', cover: 'assets/river-bend.jpg' }]])
    data.origins.set(ROW, { origin: 'mcp Notes app', changedBy: 'Notes app' })
    data.published = new Map([[ROW, 'pub.alephweb.org']])
    data.places.set(ROW, { madeAt: PLACE, geo: '41.15,-8.61', radius: 250, quiet: true })
    data.roles = new Map([[ROW, 'places']])
    data.views.set(ROW, { sort: 'due', group: null, filter: null, where: '{"all":[]}', show: null, layout: 'document', picture: 'field photo fit' })
    data.lastRepeat.set(ROW, AT + 3_600_000)
    return serialize(data)
  }

  it('writes each key on its own line, in the fixed order', () => {
    const text = rowText()
    const keys = [
      ':ICON:',
      ':COVER:',
      ':ORIGIN:',
      ':CHANGED_BY:',
      ':PUBLISHED:',
      ':MADE_AT:',
      ':GEO:',
      ':RADIUS:',
      ':QUIET:',
      ':ALEPH_ROLE:',
      ':SORT:',
      ':FILTER_QUERY:',
      ':LAYOUT:',
      ':CARD_PICTURE:',
      ':LAST_REPEAT:',
    ]
    const lines = text.split('\n').filter((l) => keys.some((k) => l.startsWith(k)))
    expect(lines).toEqual([
      ':ICON: 🧭',
      ':COVER: [[file:assets/river-bend.jpg]]',
      ':ORIGIN: mcp Notes app',
      ':CHANGED_BY: Notes app',
      ':PUBLISHED: pub.alephweb.org',
      `:MADE_AT: [[id:${PLACE}]]`,
      ':GEO: 41.15,-8.61',
      ':RADIUS: 250',
      ':QUIET: t',
      ':ALEPH_ROLE: places',
      ':SORT: due',
      ':FILTER_QUERY: {"all":[]}',
      ':LAYOUT: document',
      ':CARD_PICTURE: field photo fit',
      ':LAST_REPEAT: [2026-11-24 Tue 10:00]',
    ])
  })

  it('reads each key back into the field that holds it', () => {
    const row = read(rowText(), ROW)
    expect(row).toMatchObject({
      icon: '🧭',
      cover: '[[file:assets/river-bend.jpg]]',
      origin: 'mcp Notes app',
      changedBy: 'Notes app',
      published: 'pub.alephweb.org',
      madeAt: `[[id:${PLACE}]]`,
      geo: '41.15,-8.61',
      radius: '250',
      quiet: true,
      role: 'places',
      viewSort: 'due',
      viewWhere: '{"all":[]}',
      viewLayout: 'document',
      viewPicture: 'field photo fit',
      lastRepeat: AT + 3_600_000,
    })
    // None of them is left behind as a user property.
    expect(row.properties).toEqual([])
  })

  it('writes :ICON: and :COVER: only when set, and the icon alone when it has no cover', () => {
    const data = base()
    data.blocks.set(ROW, ['A row', AT])
    data.children.set(ROOT_BLOCK_ID, [ROW])
    expect(serialize(data)).not.toMatch(/:ICON:|:COVER:/u)
    data.looks = new Map([[ROW, { icon: '👋🏽', cover: null }]])
    const text = serialize(data)
    expect(text).toContain(':ICON: 👋🏽\n')
    expect(text).not.toContain(':COVER:')
  })

  it('writes :PUBLISHED: only when set, after :CHANGED_BY: and before :KIND:, and a value that is no domain as written', () => {
    const data = base()
    data.blocks.set(ROW, ['A row', AT])
    data.children.set(ROOT_BLOCK_ID, [ROW])
    data.blockKinds.set(ROW, 'search')
    data.origins.set(ROW, { origin: null, changedBy: 'Notes app' })
    expect(serialize(data)).not.toContain(':PUBLISHED:')
    data.published = new Map([[ROW, 'localhost:3001']])
    expect(serialize(data)).toContain(':CHANGED_BY: Notes app\n:PUBLISHED: localhost:3001\n:KIND: search\n')
    // The file is the record: a value no instance could have is kept as it was typed.
    data.published = new Map([[ROW, 'my own site, later']])
    const text = serialize(data)
    expect(text).toContain(':PUBLISHED: my own site, later\n')
    expect(read(text, ROW)).toMatchObject({ published: 'my own site, later', properties: [] })
  })

  it('writes :CARD_PICTURE: only when the picture is other than the cover, cropped', () => {
    const data = base()
    data.blocks.set(ROW, ['A row', AT])
    data.children.set(ROOT_BLOCK_ID, [ROW])
    data.views.set(ROW, { sort: null, group: null, filter: null, show: null, layout: 'cards' })
    expect(serialize(data)).not.toContain(':CARD_PICTURE:')
    data.views.set(ROW, { sort: null, group: null, filter: null, show: null, layout: 'cards', picture: 'none' })
    expect(serialize(data)).toContain(':LAYOUT: cards\n:CARD_PICTURE: none\n')
  })

  it('reads a lowercase :icon:, :cover: and :published: as fields of your own', () => {
    const row = read(`* a\n:PROPERTIES:\n:ID: a\n:icon: star\n:cover: hard\n:published: 1998\n:END:\n`, 'a')
    expect(row).toMatchObject({ icon: null, cover: null, published: null })
    expect(row.properties).toEqual([
      ['icon', 'star'],
      ['cover', 'hard'],
      ['published', '1998'],
    ])
  })

  it('writes :QUIET: only when on, and reads any other value as off', () => {
    const data = base()
    data.blocks.set(ROW, ['A row', AT])
    data.children.set(ROOT_BLOCK_ID, [ROW])
    data.places.set(ROW, { madeAt: null, geo: null, radius: null, quiet: false })
    const text = serialize(data)
    expect(text).not.toContain(':QUIET:')
    expect(read(`* a\n:PROPERTIES:\n:ID: a\n:QUIET: nil\n:END:\n`, 'a').quiet).toBe(false)
  })

  it('keeps :REQUIRED: on a Fields container as its list of keys', () => {
    const data = base()
    data.blocks.set(CONTAINER, ['Fields', AT])
    data.children.set(ROOT_BLOCK_ID, [CONTAINER])
    data.requiredByContainer.set(CONTAINER, ['rating', 'status'])
    const text = serialize(data)
    expect(text).toContain(':REQUIRED: rating status\n')
    expect(read(text, CONTAINER).requiredIds).toEqual(['rating', 'status'])
  })
})

describe('the drawer keys of a field', () => {
  function fieldText(): string {
    const data = base()
    data.blocks.set(PROPERTIES_BLOCK_ID, ['Properties', AT])
    data.blocks.set(FIELD, ['Pace', AT])
    data.children.set(ROOT_BLOCK_ID, [PROPERTIES_BLOCK_ID])
    data.children.set(PROPERTIES_BLOCK_ID, [FIELD])
    data.propDefs.push({
      id: FIELD,
      name: 'Pace',
      type: 'free',
      multi: true,
      valuesMode: 'freeform',
      suggestSaved: false,
      createdAt: AT,
      defaultValue: 'today',
      setBy: 'clock',
      inverseName: 'Paced by',
      partOf: true,
      fromParent: true,
    })
    data.roles = new Map([[FIELD, 'place-within']])
    return serialize(data)
  }

  it('keeps an icon written on its heading by hand, after its times', () => {
    const data = base()
    data.blocks.set(PROPERTIES_BLOCK_ID, ['Properties', AT])
    data.blocks.set(FIELD, ['Pace', AT])
    data.children.set(ROOT_BLOCK_ID, [PROPERTIES_BLOCK_ID])
    data.children.set(PROPERTIES_BLOCK_ID, [FIELD])
    data.propDefs.push({ id: FIELD, name: 'Pace', type: 'free', multi: true, valuesMode: 'freeform', suggestSaved: true, createdAt: AT })
    data.looks = new Map([[FIELD, { icon: '⏱️', cover: null }]])
    expect(serialize(data)).toContain(`:ID: ${FIELD}\n:CREATED: [2026-11-24 Tue 09:00]\n:ICON: ⏱️\n`)
    // A :PUBLISHED: written there by hand stays too, after the look: nothing publishes a field.
    data.published = new Map([[FIELD, 'pub.alephweb.org']])
    expect(serialize(data)).toContain(`:ID: ${FIELD}\n:CREATED: [2026-11-24 Tue 09:00]\n:ICON: ⏱️\n:PUBLISHED: pub.alephweb.org\n`)
  })

  it('writes each key a definition holds', () => {
    const text = fieldText()
    expect(text).toContain(
      `:ID: ${FIELD}\n:CREATED: [2026-11-24 Tue 09:00]\n:SET_BY: clock\n:SUGGEST: false\n:DEFAULT: today\n:INVERSE: Paced by\n:PART_OF: t\n:FROM_PARENT: t\n:ALEPH_ROLE: place-within\n:END:\n`,
    )
  })

  it('reads each key back into its field', () => {
    expect(read(fieldText(), FIELD)).toMatchObject({
      propSetBy: 'clock',
      propSuggest: false,
      propDefault: 'today',
      propInverse: 'Paced by',
      propPartOf: true,
      propFromParent: true,
      role: 'place-within',
    })
  })

  it('reads :SUGGEST: as on for any word but false, and :PART_OF: as off for any word but t', () => {
    const d = read(`* a\n:PROPERTIES:\n:ID: a\n:SUGGEST: fasle\n:PART_OF: yes\n:FROM_PARENT: yes\n:END:\n`, 'a')
    expect(d).toMatchObject({ propSuggest: true, propPartOf: false, propFromParent: false })
  })
})

describe("the drawer key of a Date field's display (docs/plans/date-display.md)", () => {
  function dateText(dateShow?: 'day' | 'time' | 'both'): string {
    const data = base()
    data.blocks.set(PROPERTIES_BLOCK_ID, ['Properties', AT])
    data.blocks.set(FIELD, ['When', AT])
    data.children.set(ROOT_BLOCK_ID, [PROPERTIES_BLOCK_ID])
    data.children.set(PROPERTIES_BLOCK_ID, [FIELD])
    data.propDefs.push({
      id: FIELD,
      name: 'When',
      type: 'date',
      multi: false,
      valuesMode: 'freeform',
      suggestSaved: true,
      createdAt: AT,
      ...(dateShow === undefined ? {} : { dateShow }),
    })
    return serialize(data)
  }

  it('writes :DATE_SHOW: only for day and time, after :FROM_PARENT:', () => {
    expect(dateText('day')).toContain(':DATE_SHOW: day\n:END:')
    expect(dateText('time')).toContain(':DATE_SHOW: time\n:END:')
    expect(dateText('both')).not.toContain('DATE_SHOW')
    expect(dateText()).not.toContain('DATE_SHOW')
  })

  it('reads it back, and reads a missing or mistyped one as both', () => {
    expect(read(dateText('day'), FIELD).propDateShow).toBe('day')
    expect(read(dateText('time'), FIELD).propDateShow).toBe('time')
    expect(read(dateText(), FIELD).propDateShow).toBe('both')
    expect(read(`* a\n:PROPERTIES:\n:ID: a\n:DATE_SHOW: dya\n:END:\n`, 'a').propDateShow).toBe('both')
  })
})

describe('the drawer keys of a tag', () => {
  function tagText(): string {
    const data = base()
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['place', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.tagExtends.set(TAG, ['venue', 'outdoor', 'public-space'])
    data.roles = new Map([[TAG, 'places']])
    return serialize(data)
  }

  it('writes :EXTENDS: with one space between its names and :ALEPH_ROLE: last', () => {
    expect(tagText()).toContain(`:ID: ${TAG}\n:CREATED: [2026-11-24 Tue 09:00]\n:EXTENDS: venue outdoor public-space\n:ALEPH_ROLE: places\n:END:\n`)
  })

  it('keeps an icon and a cover written on its heading by hand, after its times', () => {
    const data = base()
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['place', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.looks = new Map([[TAG, { icon: '📍', cover: 'assets/map.png' }]])
    const text = serialize(data)
    expect(text).toContain(`:ID: ${TAG}\n:CREATED: [2026-11-24 Tue 09:00]\n:ICON: 📍\n:COVER: [[file:assets/map.png]]\n:END:\n`)
    expect(read(text, TAG)).toMatchObject({ icon: '📍', cover: '[[file:assets/map.png]]' })
  })

  it('keeps a :PUBLISHED: written on its heading by hand, after its look and before its colour', () => {
    const data = base()
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['place', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.looks = new Map([[TAG, { icon: '📍', cover: null }]])
    data.published = new Map([[TAG, 'pub.alephweb.org']])
    data.tagColors.set(TAG, 'teal')
    const text = serialize(data)
    expect(text).toContain(`:ID: ${TAG}\n:CREATED: [2026-11-24 Tue 09:00]\n:ICON: 📍\n:PUBLISHED: pub.alephweb.org\n:COLOR: teal\n:END:\n`)
    expect(read(text, TAG)).toMatchObject({ published: 'pub.alephweb.org' })
  })

  it('reads the names and the role back', () => {
    expect(read(tagText(), TAG)).toMatchObject({ extends: ['venue', 'outdoor', 'public-space'], role: 'places' })
  })

  it('reads names split by a run of spaces, and an empty :ALEPH_ROLE: as none', () => {
    const t = read(`* a\n:PROPERTIES:\n:ID: a\n:EXTENDS: venue   outdoor\n:ALEPH_ROLE:\n:END:\n`, 'a')
    expect(t).toMatchObject({ extends: ['venue', 'outdoor'], role: null })
  })
})
