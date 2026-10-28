// The folder's layout (EA12, docs/plans/ea12-the-folder-of-org-files.md):
// the writer's cut into files, and the join a load reads.

import { describe, expect, it } from 'vitest'
import { joinFolder, libraryFile, namedByLayout, ownLinesAsTop, splitText } from './folder.js'
import { serialize, serializeFolder } from './serialize.js'
import { emptySerializeData, type SerializeData } from './serialize-types.js'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
} from './types.js'

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0).getTime()

/** A small workspace: rows on Home, two Library months, a day, a tag and a field. */
function workspace(): SerializeData {
  const data = emptySerializeData()
  const created = at(2026, 9, 25, 14)
  const block = (id: string, content: string, when = created) => data.blocks.set(id, [content, when, when])
  const place = (parent: string, ...kids: string[]) => data.children.set(parent, kids)
  block(ROOT_BLOCK_ID, 'Root')
  block(HOME_BLOCK_ID, 'Home')
  block(LIBRARY_BLOCK_ID, 'Library')
  block(DAYS_BLOCK_ID, 'Calendar')
  block(TAGS_BLOCK_ID, 'Tags')
  block(PROPERTIES_BLOCK_ID, 'Properties')
  block(FAVORITES_BLOCK_ID, 'Favorites')
  place(ROOT_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID)

  block('h1', 'A row on Home')
  block('h2', 'Under it')
  place(HOME_BLOCK_ID, 'h1')
  place('h1', 'h2')
  data.notes.set('h1', '* not a heading\nsecond line')

  // Pages in creation order: March, then two in October.
  block('p1', 'Mike', at(2026, 3, 2))
  block('p2', 'Kickoff', at(2026, 10, 1))
  block('p3', 'Notes', at(2026, 10, 20))
  block('p3a', 'a row of Notes', at(2026, 10, 20))
  place(LIBRARY_BLOCK_ID, 'p1', 'p2', 'p3')
  place('p3', 'p3a')
  data.tags.set('p1', ['pessoa'])
  data.views.set(LIBRARY_BLOCK_ID, { sort: 'created desc', group: null, filter: null, show: null })

  block('y', '2026')
  block('m', '2026-10 October')
  block('d', '2026-10-28 Wednesday')
  block('d1', 'met [[id:p1][Mike]]')
  place(DAYS_BLOCK_ID, 'y')
  place('y', 'm')
  place('m', 'd')
  place('d', 'd1', 'p2')
  data.clonedCanonical.set('p2', LIBRARY_BLOCK_ID)
  data.linkedIds.add('p1')
  // An empty month: no file at all.
  block('m9', '2026-09 September')
  place('y', 'm9', 'm')

  block('t', 'pessoa')
  place(TAGS_BLOCK_ID, 't')
  data.tagColors.set('t', 'blue')

  data.propDefs.push({ id: 'f', name: 'Role', type: 'text', multi: false, createdAt: created, updatedAt: created } as SerializeData['propDefs'][number])
  block('f', 'Role')
  place(PROPERTIES_BLOCK_ID, 'f')

  place(FAVORITES_BLOCK_ID, 'p1')
  data.clonedCanonical.set('p1', LIBRARY_BLOCK_ID)
  return data
}

describe('the folder', () => {
  it('cuts the tree into a file per anchor, year, month and Library month', () => {
    const files = serializeFolder(workspace())
    expect([...files.keys()].sort()).toEqual([
      'calendar.org',
      'calendar/2026-10.org',
      'calendar/2026.org',
      'favorites.org',
      'home.org',
      'library.org',
      'library/2026-03.org',
      'library/2026-10.org',
      'properties.org',
      'tags.org',
    ])
    expect(files.get('home.org')).toBe(
      [
        ':PROPERTIES:',
        `:ID: ${HOME_BLOCK_ID}`,
        ':CREATED: [2026-09-25 Fri 14:00]',
        ':UPDATED: [2026-09-25 Fri 14:00]',
        ':END:',
        '#+title: Home',
        '* A row on Home',
        ':PROPERTIES:',
        ':ID: h1',
        ':CREATED: [2026-09-25 Fri 14:00]',
        ':UPDATED: [2026-09-25 Fri 14:00]',
        ':END:',
        ',* not a heading',
        'second line',
        '** Under it',
        ':PROPERTIES:',
        ':ID: h2',
        ':CREATED: [2026-09-25 Fri 14:00]',
        ':UPDATED: [2026-09-25 Fri 14:00]',
        ':END:',
        '',
      ].join('\n'),
    )
    // The Library's own lines, its sort among them, and nothing else.
    expect(files.get('library.org')).toContain(':SORT: created desc\n:END:\n#+title: Library\n')
    expect(files.get('library.org')).not.toContain('\n* ')
    expect(files.get('library/2026-10.org')).toMatch(/^\* Kickoff\n(.|\n)*\n\* Notes\n(.|\n)*\n\*\* a row of Notes\n/u)
    // A day is a level-1 heading of its month, its rows under it.
    expect(files.get('calendar/2026-10.org')).toContain('#+title: 2026-10 October\n* 2026-10-28 Wednesday\n')
    expect(files.get('calendar/2026-10.org')).toContain('** [[id:p2][Kickoff]]\n')
    expect(files.get('calendar/2026.org')).toMatch(/#\+title: 2026\n$/u)
  })

  it('joins back into the one text', () => {
    const data = workspace()
    expect(joinFolder(serializeFolder(data))).toEqual({ text: serialize(data), leftOut: [] })
  })

  it('makes Root with Home’s creation time', () => {
    const data = workspace()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at(2020, 1, 1), at(2021, 1, 1)])
    const joined = joinFolder(serializeFolder(data)).text
    expect(joined.slice(0, joined.indexOf('** Home'))).toBe(
      `* Root\n:PROPERTIES:\n:ID: ${ROOT_BLOCK_ID}\n:CREATED: [2026-09-25 Fri 14:00]\n:UPDATED: [2026-09-25 Fri 14:00]\n:END:\n`,
    )
  })

  it('keeps the preamble at the top of Home’s file', () => {
    const data = workspace()
    data.preamble = '# -*- mode: org -*-\n'
    const files = serializeFolder(data)
    expect(files.get('home.org')!.startsWith('# -*- mode: org -*-\n:PROPERTIES:\n')).toBe(true)
    expect(joinFolder(files).text).toBe(serialize(data))
  })

  it('writes a node’s planning line and note after its title', () => {
    const own = ' DONE Home  :x:\nCLOSED: [2026-10-01 Thu 10:00]\n:PROPERTIES:\n:ID: a\n:END:\na note\n'
    expect(ownLinesAsTop(own)).toBe(':PROPERTIES:\n:ID: a\n:END:\n#+title: DONE Home  :x:\nCLOSED: [2026-10-01 Thu 10:00]\na note\n')
    const data = workspace()
    data.notes.set(HOME_BLOCK_ID, 'about Home')
    data.taskStates.set(DAYS_BLOCK_ID, 'todo')
    expect(joinFolder(serializeFolder(data)).text).toBe(serialize(data))
  })

  it('names what the layout leaves out', () => {
    const files = new Map(serializeFolder(workspace()))
    files.set('home 2.org', '* a conflict copy\n')
    files.set('library/2026-03.org', `#+startup: overview\n${files.get('library/2026-03.org')}`)
    expect(joinFolder(files).leftOut).toEqual(['library/2026-03.org: the lines before its first heading', 'home 2.org'])
  })

  it('reads a file whose top an edit outside Aleph changed', () => {
    const files = new Map(serializeFolder(workspace()))
    // No title: the anchor's name. No drawer: the anchor's id from the path.
    files.set('tags.org', '* pessoa\n')
    files.set('calendar/2026.org', '')
    const text = joinFolder(files).text
    expect(text).toContain(`** Tags\n:PROPERTIES:\n:ID: ${TAGS_BLOCK_ID}\n:END:\n*** pessoa\n`)
    expect(text).toContain('*** 2026\n**** 2026-10 October\n')
  })

  it('puts a year whose file went back above its months', () => {
    const files = new Map(serializeFolder(workspace()))
    files.delete('calendar/2026.org')
    expect(joinFolder(files).text).toContain('*** 2026\n**** 2026-10 October\n')
  })

  it('cuts the one text into the files the writer writes', () => {
    const data = workspace()
    data.preamble = '# -*- mode: org -*-\n'
    expect(splitText(serialize(data))).toEqual(serializeFolder(data))
  })

  it('cuts a text written by hand, its pages with no time in today’s month', () => {
    const now = at(2026, 10, 28)
    const files = splitText(
      [
        '* Root',
        '** Home',
        ':PROPERTIES:',
        `:ID: ${HOME_BLOCK_ID}`,
        ':END:',
        '*** a row',
        '** Library',
        ':PROPERTIES:',
        `:ID: ${LIBRARY_BLOCK_ID}`,
        ':END:',
        '*** a page',
        '** Calendar',
        ':PROPERTIES:',
        `:ID: ${DAYS_BLOCK_ID}`,
        ':END:',
        '*** 2026',
        '**** 2026-10 October',
        '***** 2026-10-28 Wednesday',
        '** Something else',
        '',
      ].join('\n'),
      now,
    )
    expect(Object.fromEntries(files)).toEqual({
      'home.org': `:PROPERTIES:\n:ID: ${HOME_BLOCK_ID}\n:END:\n#+title: Home\n* a row\n* Something else\n`,
      'library.org': `:PROPERTIES:\n:ID: ${LIBRARY_BLOCK_ID}\n:END:\n#+title: Library\n`,
      'library/2026-10.org': '* a page\n',
      'calendar.org': `:PROPERTIES:\n:ID: ${DAYS_BLOCK_ID}\n:END:\n#+title: Calendar\n`,
      'calendar/2026.org': '#+title: 2026\n',
      'calendar/2026-10.org': '#+title: 2026-10 October\n* 2026-10-28 Wednesday\n',
    })
  })

  it('names the layout’s files', () => {
    for (const path of ['home.org', 'calendar/2026.org', 'calendar/2026-12.org', 'library/2026-01.org', 'favorites.org']) {
      expect(namedByLayout(path)).toBe(true)
    }
    for (const path of ['home 2.org', 'calendar/2026-13.org', 'library/2026.org', 'showoff.org', 'pages/x.org']) {
      expect(namedByLayout(path)).toBe(false)
    }
    expect(libraryFile(at(2026, 10, 31, 23))).toBe('library/2026-10.org')
  })
})
