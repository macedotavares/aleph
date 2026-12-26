// The folder's layout (EA12, docs/plans/ea12-the-folder-of-org-files.md):
// the writer's cut into files, and the join a load reads.

import { hostTimeZone, present, yearBlockId } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { joinFolder, libraryFile, namedByLayout, ownLinesAsTop, sharedFile, sharedIdOf, splitText } from './folder.js'
import { serialize, serializeFolder } from './serialize.js'
import type { SerializeData } from './serialize-types.js'
import { anchoredWorkspace } from '../test-support/org-tests.js'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  SHARED_BLOCK_ID,
  TAGS_BLOCK_ID,
} from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0).getTime()
const Y2026 = yearBlockId(2026)

/** A small workspace: rows on Home, two Library months, a day, a tag and a field. */
function workspace(): SerializeData {
  const created = at(2026, 9, 25, 14)
  const { data, block, place } = anchoredWorkspace(ZONE, created)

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

  block(Y2026, '2026')
  block('m', '2026-10 October')
  block('d', '2026-10-28 Wednesday')
  block('d1', 'met [[id:p1][Mike]]')
  place(DAYS_BLOCK_ID, Y2026)
  place(Y2026, 'm')
  place('m', 'd')
  place('d', 'd1', 'p2')
  data.clonedCanonical.set('p2', LIBRARY_BLOCK_ID)
  data.linkedIds.add('p1')
  // An empty month: no file at all.
  block('m9', '2026-09 September')
  place(Y2026, 'm9', 'm')

  block('t', 'pessoa')
  place(TAGS_BLOCK_ID, 't')
  data.tagColors.set('t', 'blue')

  data.propDefs.push({ id: 'f', name: 'Role', type: 'free', multi: false, createdAt: created, updatedAt: created } as SerializeData['propDefs'][number])
  block('f', 'Role')
  place(PROPERTIES_BLOCK_ID, 'f')

  place(FAVORITES_BLOCK_ID, 'p1')
  data.clonedCanonical.set('p1', LIBRARY_BLOCK_ID)
  return data
}

/** A node's id as `newBlockId` writes one: the form that names a file in `shared/`. */
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const LIST = '019b5a10-0000-7000-8000-00000000a002'

/** `workspace()` with a node shared with other people: Trip plan, placed on the day, its home the Shared node. */
function withSharedNode(): SerializeData {
  const data = workspace()
  const block = (id: string, content: string) => data.blocks.set(id, [content, at(2026, 10, 28), at(2026, 10, 28)])
  block(SHARED_BLOCK_ID, 'Shared')
  block(TRIP, 'Trip plan')
  block('t1', 'Book the ferry')
  block('t2', 'Pack [[id:p1][Mike]] and maps')
  block('t3', 'Call the harbour office')
  data.children.set(ROOT_BLOCK_ID, [...present(data.children.get(ROOT_BLOCK_ID)), SHARED_BLOCK_ID])
  data.children.set(SHARED_BLOCK_ID, [TRIP])
  data.children.set(TRIP, ['t1', 't2', 't3'])
  data.children.set('d', ['d1', 'p2', TRIP])
  data.clonedCanonical.set(TRIP, SHARED_BLOCK_ID)
  return data
}

describe('the folder', () => {
  it('writes a shared node in a file named for its id, a link line where it is placed, and no file for the Shared node (D8)', () => {
    const files = serializeFolder(withSharedNode())
    expect([...files.keys()].filter(path => path.startsWith('shared'))).toEqual([`shared/${TRIP}.org`])
    expect(files.get(sharedFile(TRIP))).toBe(
      [
        ':PROPERTIES:',
        `:ID: ${TRIP}`,
        ':CREATED: [2026-10-28 Wed 09:00]',
        ':END:',
        '#+title: Trip plan',
        '* Book the ferry',
        ':PROPERTIES:',
        ':ID: t1',
        ':CREATED: [2026-10-28 Wed 09:00]',
        ':END:',
        '* Pack [[id:p1][Mike]] and maps',
        ':PROPERTIES:',
        ':ID: t2',
        ':CREATED: [2026-10-28 Wed 09:00]',
        ':END:',
        '* Call the harbour office',
        ':PROPERTIES:',
        ':ID: t3',
        ':CREATED: [2026-10-28 Wed 09:00]',
        ':END:',
        '',
      ].join('\n'),
    )
    // Its place on the day is one link line, and its rows are in no other file.
    expect(files.get('calendar/2026-10.org')).toContain(`** [[id:${TRIP}][Trip plan]]\n`)
    expect([...files].filter(([path, text]) => path !== sharedFile(TRIP) && text.includes('Book the ferry')).map(([path]) => path)).toEqual([])
  })

  it('joins a folder with a shared file into the one text, and splits it back to the same files', () => {
    const data = withSharedNode()
    const files = serializeFolder(data)
    const joined = joinFolder(files)
    expect(joined).toEqual({ text: serialize(data), leftOut: [] })
    // The Shared node hangs under Root after the anchors, quiet: an id, a title, no times.
    expect(joined.text).toContain(`** Shared\n:PROPERTIES:\n:ID: ${SHARED_BLOCK_ID}\n:END:\n*** Trip plan\n:PROPERTIES:\n:ID: ${TRIP}\n`)
    expect(joined.text).toContain('**** Book the ferry\n')
    expect(splitText(joined.text, ZONE)).toEqual(files)
  })

  it('writes the same files with a shared node as without one, the shared file and its link line aside', () => {
    const plain = workspace()
    plain.blocks.set(TRIP, ['Trip plan', at(2026, 10, 28), at(2026, 10, 28)])
    plain.children.set('d', ['d1', 'p2', TRIP])
    const before = serializeFolder(plain)
    const after = serializeFolder(withSharedNode())
    expect([...after.keys()].filter(path => path !== sharedFile(TRIP)).sort()).toEqual([...before.keys()].sort())
    expect([...before].filter(([path, text]) => path !== 'calendar/2026-10.org' && after.get(path) !== text).map(([path]) => path)).toEqual([])
    // And a folder that holds no shared file joins with no Shared node.
    expect(joinFolder(before).text).not.toContain(SHARED_BLOCK_ID)
  })

  it('orders the shared nodes by their ids under the Shared node, whatever order the folder lists them in', () => {
    const data = withSharedNode()
    data.blocks.set(LIST, ['Camping list', at(2026, 10, 28), at(2026, 10, 28)])
    data.children.set(SHARED_BLOCK_ID, [TRIP, LIST])
    const files = serializeFolder(data)
    const backwards = new Map([...files].reverse())
    expect(joinFolder(backwards).text).toBe(serialize(data))
  })

  it('leaves out the Shared node while it holds no node, and puts a node whose id names no file at Home’s end', () => {
    const empty = withSharedNode()
    empty.children.set(SHARED_BLOCK_ID, [])
    empty.children.set('d', ['d1', 'p2'])
    const written = new Set<string>()
    const files = serializeFolder(empty, written)
    expect([...files.keys()].some(path => path.startsWith('shared'))).toBe(false)
    expect(written.has(SHARED_BLOCK_ID)).toBe(false)
    expect(serialize(empty)).not.toContain(SHARED_BLOCK_ID)
    expect(joinFolder(files).text).toBe(serialize(empty))

    // An id typed by hand in another form names no file: its node is kept, in Home's file.
    const odd = withSharedNode()
    odd.blocks.set('../Trip', ['A hand-made id', at(2026, 10, 28), at(2026, 10, 28)])
    odd.children.set(SHARED_BLOCK_ID, [TRIP, '../Trip'])
    const oddFiles = serializeFolder(odd)
    expect([...oddFiles.keys()].filter(path => path.startsWith('shared'))).toEqual([sharedFile(TRIP)])
    expect(present(oddFiles.get('home.org')).endsWith('* A hand-made id\n:PROPERTIES:\n:ID: ../Trip\n:CREATED: [2026-10-28 Wed 09:00]\n:END:\n')).toBe(true)
    expect(splitText(serialize(odd), ZONE)).toEqual(oddFiles)
  })

  it('reads a shared file with no drawer as the node its path names', () => {
    const files = new Map([
      ['home.org', ':PROPERTIES:\n:ID: ' + HOME_BLOCK_ID + '\n:END:\n#+title: Home\n'],
      [sharedFile(TRIP), '#+title: Trip plan\n* Book the ferry\n'],
    ])
    expect(joinFolder(files).text).toContain(`*** Trip plan\n:PROPERTIES:\n:ID: ${TRIP}\n:END:\n**** Book the ferry\n`)
  })

  it('cuts the tree into a file per anchor, year, month and Library month', () => {
    const files = serializeFolder(workspace())
    // No file for the Calendar, the Library or the year, which say nothing (EA12c).
    expect([...files.keys()].sort()).toEqual([
      'calendar/2026-10.org',
      'favorites.org',
      'home.org',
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
        ':END:',
        '#+title: Home',
        '* A row on Home',
        ':PROPERTIES:',
        ':ID: h1',
        ':CREATED: [2026-09-25 Fri 14:00]',
        ':END:',
        ',* not a heading',
        'second line',
        '** Under it',
        ':PROPERTIES:',
        ':ID: h2',
        ':CREATED: [2026-09-25 Fri 14:00]',
        ':END:',
        '',
      ].join('\n'),
    )
    expect(files.get('library/2026-10.org')).toMatch(/^\* Kickoff\n(.|\n)*\n\* Notes\n(.|\n)*\n\*\* a row of Notes\n/u)
    // A day is a level-1 heading of its month, its rows under it.
    expect(files.get('calendar/2026-10.org')).toContain('#+title: 2026-10 October\n* 2026-10-28 Wednesday\n')
    expect(files.get('calendar/2026-10.org')).toContain('** [[id:p2][Kickoff]]\n')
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
      `* Root\n:PROPERTIES:\n:ID: ${ROOT_BLOCK_ID}\n:CREATED: [2026-09-25 Fri 14:00]\n:END:\n`,
    )
  })

  it('keeps the preamble at the top of Home’s file', () => {
    const data = workspace()
    data.preamble = '# -*- mode: org -*-\n'
    const files = serializeFolder(data)
    expect(present(files.get('home.org')).startsWith('# -*- mode: org -*-\n:PROPERTIES:\n')).toBe(true)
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
    files.set('library/2026-03.org', `#+startup: overview\n${String(files.get('library/2026-03.org'))}`)
    expect(joinFolder(files).leftOut).toEqual(['library/2026-03.org: the lines before its first heading', 'home 2.org'])
  })

  it('reads a file whose top an edit outside Aleph changed', () => {
    const files = new Map(serializeFolder(workspace()))
    // No title: the anchor's name. No drawer: the anchor's id from the path.
    files.set('tags.org', '* pessoa\n')
    files.set('calendar/2026.org', '')
    const text = joinFolder(files).text
    expect(text).toContain(`** Tags\n:PROPERTIES:\n:ID: ${TAGS_BLOCK_ID}\n:END:\n*** pessoa\n`)
    expect(text).toContain(`*** 2026\n:PROPERTIES:\n:ID: ${Y2026}\n:END:\n**** 2026-10 October\n`)
  })

  it('makes the Calendar, the Library and a year where no file holds them, a year with its date’s id (EA12c)', () => {
    const files = serializeFolder(workspace())
    expect(files.has('calendar/2026.org')).toBe(false)
    const text = joinFolder(files).text
    expect(text).toContain(`** Library\n:PROPERTIES:\n:ID: ${LIBRARY_BLOCK_ID}\n:END:\n*** Mike`)
    expect(text).toContain(`** Calendar\n:PROPERTIES:\n:ID: ${DAYS_BLOCK_ID}\n:END:\n*** 2026\n:PROPERTIES:\n:ID: ${Y2026}\n:END:\n**** 2026-10 October\n`)
  })

  it('writes a quiet node’s file once it says something', () => {
    const data = workspace()
    data.notes.set(LIBRARY_BLOCK_ID, 'where pages live')
    data.notes.set(Y2026, 'a year of work')
    const files = serializeFolder(data)
    expect(files.get('library.org')).toBe(`:PROPERTIES:\n:ID: ${LIBRARY_BLOCK_ID}\n:END:\n#+title: Library\nwhere pages live\n`)
    expect(files.get('calendar/2026.org')).toBe(`:PROPERTIES:\n:ID: ${Y2026}\n:END:\n#+title: 2026\na year of work\n`)
    expect(files.has('calendar.org')).toBe(false)
    expect(joinFolder(files).text).toBe(serialize(data))
  })

  // Found by the writer's walk in the jobs process (FX2 step 6): a year holding a value, whose Properties outline the
  // writer writes first under it and the join put after the months' files.
  it('joins a node’s Properties outline before the files under it, as the writer writes it', () => {
    const data = workspace()
    data.tags.set(Y2026, ['pessoa'])
    data.propertyValues.set(Y2026, [{ property: null, name: 'stage', values: [['done', null]] }])
    data.propertyValues.set(DAYS_BLOCK_ID, [{ property: null, name: 'stage', values: [['open', null]] }])
    const files = serializeFolder(data)
    expect(files.get('calendar/2026.org')).toContain('* Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n** stage\n*** done\n')
    expect(joinFolder(files).text).toBe(serialize(data))
  })

  it('keeps a year’s file, saying nothing, while a link or a pin names it and no month’s file is under it', () => {
    // No month under it writes a file, so the join can't make it: a pin in
    // Favorites, or a link, would point at a year no file holds.
    const pinned = workspace()
    pinned.children.set(Y2026, ['m9'])
    pinned.children.set(FAVORITES_BLOCK_ID, ['p1', Y2026])
    pinned.clonedCanonical.set(Y2026, DAYS_BLOCK_ID)
    const files = serializeFolder(pinned)
    expect(files.get('calendar/2026.org')).toBe(`:PROPERTIES:\n:ID: ${Y2026}\n:END:\n#+title: 2026\n`)
    expect(joinFolder(files).text).toBe(serialize(pinned))

    const linked = workspace()
    linked.children.set(Y2026, ['m9'])
    linked.linkedIds.add(Y2026)
    expect(serializeFolder(linked).has('calendar/2026.org')).toBe(true)
    expect(joinFolder(serializeFolder(linked)).text).toBe(serialize(linked))

    // With a month's file under it, the join makes it, and its file goes.
    const withMonth = workspace()
    withMonth.linkedIds.add(Y2026)
    expect(serializeFolder(withMonth).has('calendar/2026.org')).toBe(false)
    expect(joinFolder(serializeFolder(withMonth)).text).toBe(serialize(withMonth))
  })

  it('cuts the one text into the files the writer writes', () => {
    const data = workspace()
    data.preamble = '# -*- mode: org -*-\n'
    expect(splitText(serialize(data), ZONE)).toEqual(serializeFolder(data))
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
      ZONE,
      now,
    )
    // The Calendar, the Library and the year say nothing: no file (EA12c).
    expect(Object.fromEntries(files)).toEqual({
      'home.org': `:PROPERTIES:\n:ID: ${HOME_BLOCK_ID}\n:END:\n#+title: Home\n* a row\n* Something else\n`,
      'library/2026-10.org': '* a page\n',
      'calendar/2026-10.org': '#+title: 2026-10 October\n* 2026-10-28 Wednesday\n',
    })
  })

  // The folder's own reader of a heading's drawer (O9 of the test audit): a planning line before the drawer,
  // indented and not, an indented drawer with its keys in other case, and a drawer left open.
  it('dates each page by its drawer in a text edited outside Aleph', () => {
    const now = at(2026, 10, 28)
    const files = splitText(
      [
        '* Root',
        '** Library',
        '  :PROPERTIES:',
        `  :ID: ${LIBRARY_BLOCK_ID}`,
        '  :END:',
        '*** a planned page',
        'SCHEDULED: <2026-09-03 Thu>',
        ':PROPERTIES:',
        ':CREATED: [2026-08-14 Fri 09:00]',
        ':END:',
        '*** an indented page',
        '  DEADLINE: <2026-09-03 Thu>',
        '  :PROPERTIES:',
        '  :created: [2026-07-02 Thu 09:00]',
        '  :END:',
        '*** a page left open',
        ':PROPERTIES:',
        '*** a dated page',
        ':PROPERTIES:',
        ':CREATED: [2026-06-10 Wed 09:00]',
        ':END:',
        '',
      ].join('\n'),
      ZONE,
      now,
    )
    expect(files.get('home.org') ?? '').not.toContain('Library')
    expect(files.get('library/2026-08.org')).toContain('* a planned page\n')
    expect(files.get('library/2026-07.org')).toContain('* an indented page\n')
    expect(files.get('library/2026-10.org')).toBe('* a page left open\n:PROPERTIES:\n')
    expect(files.get('library/2026-06.org')).toContain('* a dated page\n')
  })

  it('names the layout’s files', () => {
    for (const path of ['home.org', 'calendar/2026.org', 'calendar/2026-12.org', 'library/2026-01.org', 'favorites.org', `shared/${TRIP}.org`]) {
      expect(namedByLayout(path)).toBe(true)
    }
    for (const path of [
      'home 2.org',
      'calendar/2026-13.org',
      'library/2026.org',
      'notes.org',
      'pages/x.org',
      // In `shared/`, only a file named for an id in the form Aleph writes.
      'shared.org',
      'shared/notes.org',
      `shared/${TRIP.toUpperCase()}.org`,
      `shared/${TRIP} 2.org`,
      `shared/sub/${TRIP}.org`,
      `shared/${TRIP}.txt`,
    ]) {
      expect(namedByLayout(path)).toBe(false)
    }
    expect(sharedIdOf(sharedFile(TRIP))).toBe(TRIP)
    expect(sharedIdOf('library/2026-01.org')).toBeNull()
    expect(libraryFile(at(2026, 10, 31, 23), ZONE)).toBe('library/2026-10.org')
  })
})
