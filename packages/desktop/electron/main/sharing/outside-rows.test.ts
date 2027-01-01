// Rows made, moved and deleted in a shared node by another path than the window (docs/plans/shared-node.md, SN2
// step 5): Bea edits her `shared/<id>.org` outside Aleph, adding a heading, moving one and deleting one, and her
// index reloads the file as the app does when the folder changes. Each change reaches Ana through the node's
// translator, and both documents, both indexes and both files agree after.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { joinFolder } from '@aleph/org'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { loadBroadcast } from '../org-sync/load-files.js'
import { reloadByHeading } from '../org-sync/reload-plan.js'
import type { WorkspaceTexts } from '../org-sync/reload-types.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { renderFolder } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { createBlock } from '../services/block-edits.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  NOTES,
  documentOf,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function join(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

/** Ana with the trip plan shared, and Bea joined to it by a link, both holding the same document. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  // It lands in Network alone (docs/plans/network.md, rule 13): Bea places it in her outline, so her files hold it.
  b.place(TRIP)
  await until('both see two members', async () => (await a.service.nodes())[0]?.members.length === 2 && (await b.service.nodes())[0]?.members.length === 2)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return { a, b }
}

/** What a save of `one`'s index writes into its folder, joined as the reload reads it. */
function saved(one: Member): WorkspaceTexts {
  const rendered = renderFolder(one.db)
  return { text: joinFolder(rendered.files).text, trash: renderTrash(one.db, rendered.written).text }
}

/** `edit` made to `one`'s folder outside Aleph, and the index reloaded from it as the app reloads a changed folder. */
function editOutside(one: Member, edit: (text: string) => string): void {
  const before = saved(one)
  const after = { text: edit(before.text), trash: before.trash }
  expect(after.text).not.toBe(before.text)
  const reloaded = reloadByHeading(one.db, before, after, { syncTagTemplate: loadBroadcast, now: Date.now() })
  expect(reloaded.ok).toBe(true)
}

/** The heading of `title` in the joined text, with its drawer: the lines from it to the next heading. */
function headingOf(text: string, title: string): string {
  const at = text.indexOf(` ${title}\n`)
  const start = text.lastIndexOf('\n', at) + 1
  const next = text.indexOf('\n*', at)
  return text.slice(start, next === -1 ? text.length : next + 1)
}

/** The stars of a heading's line. */
const starsOf = (held: string): string => /^\*+/.exec(held)?.[0] ?? ''

/** The rows under `parent` in a member's index, out of the Trash, in order, by their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare(
      `SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]

const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]

/** Everything that holds the node agrees, once quiet: the documents, the lists, the files, and `shared_blocks` as the whole fill names it. */
async function agree(a: Member, b: Member): Promise<void> {
  await a.service.idle()
  await b.service.idle()
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP)).catch(() => undefined)
  expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
  await until('both files agree', () => a.sharedFile(TRIP) === b.sharedFile(TRIP)).catch(() => undefined)
  expect(b.sharedFile(TRIP)).toBe(a.sharedFile(TRIP))
  expect(sharedRows(b)).toEqual(sharedRows(a))
  for (const one of [a, b]) expect(fillSharedBlocks(one.db)).toEqual({ joined: [], left: [] })
  expect(a.notes).toEqual([])
  expect(b.notes).toEqual([])
}

describe('rows a member changes in the shared file outside Aleph', () => {
  it('a heading Bea adds in her shared file reaches Ana as a row of the node', async () => {
    const { a, b } = await pair()
    editOutside(b, (text) => text.replace(headingOf(text, 'Book the ferry'), (held) => `${held}${starsOf(held)} Check the tide\n`))
    await until('Ana’s index holds Bea’s row', () => under(a, TRIP).includes('Check the tide'))
    expect(under(a, TRIP)).toEqual(['Book the ferry', 'Check the tide', 'Pack the maps'])
    await agree(a, b)
  }, 60_000)

  it('a heading Bea moves in her shared file stands in the same place for Ana', async () => {
    const { a, b } = await pair()
    // The harbour map goes from under the maps to the top of the plan.
    editOutside(b, (text) => {
      const map = headingOf(text, 'The harbour map')
      const ferry = headingOf(text, 'Book the ferry')
      return text.replace(map, '').replace(ferry, `${map.replace(/^\*+/, starsOf(ferry))}${ferry}`)
    })
    await until('Ana’s index holds the map at the top', () => under(a, TRIP)[0] === 'The harbour map')
    expect(under(a, TRIP)).toEqual(['The harbour map', 'Book the ferry', 'Pack the maps'])
    expect(under(a, PACK)).toEqual([])
    await agree(a, b)
  }, 60_000)

  it('a heading Bea deletes in her shared file leaves the node for Ana', async () => {
    const { a, b } = await pair()
    editOutside(b, (text) => text.replace(headingOf(text, 'Book the ferry'), ''))
    await until('Ana’s index holds the plan without the ferry', () => !under(a, TRIP).includes('Book the ferry'))
    expect(under(a, TRIP)).toEqual(['Pack the maps'])
    expect(a.text(FERRY) === undefined || a.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(FERRY) !== undefined).toBe(true)
    await agree(a, b)
  }, 60_000)

  it('a heading Ana moves from her own file into the shared one joins the node for Bea, and one she moves out leaves it', async () => {
    const { a, b } = await pair()
    // Ana's Notes, a row of her own, go under the trip plan's last row.
    editOutside(a, (text) => {
      const notes = headingOf(text, 'Notes')
      const map = headingOf(text, 'The harbour map')
      return text.replace(notes, '').replace(map, `${map}${notes.replace(/^\*+/, starsOf(headingOf(text, 'Pack the maps')))}`)
    })
    await until('Bea’s index holds the Notes in the plan', () => under(b, TRIP).includes('Notes'))
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Notes'])
    await agree(a, b)
    expect(sharedRows(a)).toEqual([TRIP, FERRY, PACK, MAPS, NOTES].sort())
    // Then the ferry goes out of the shared file, to her Home: Bea finds it in her Trash, and Ana keeps it as her own.
    editOutside(a, (text) => {
      const ferry = headingOf(text, 'Book the ferry')
      const home = headingOf(text, 'Home')
      return text.replace(ferry, '').replace(home, `${home}${ferry.replace(/^\*+/, '***')}`)
    })
    await until('Bea’s index holds the plan without the ferry', () => !under(b, TRIP).includes('Book the ferry'))
    expect(under(b, TRIP)).toEqual(['Pack the maps', 'Notes'])
    expect(under(a, HOME_BLOCK_ID)).toContain('Book the ferry')
    await agree(a, b)
    expect(sharedRows(a)).toEqual([TRIP, PACK, MAPS, NOTES].sort())
  }, 60_000)
})

// backlog #2394: the shared document carries no tags or fields until step 1c (docs/plans/network-1-people.md). One
// typed in Emacs on a shared row stays in that member's file and index, and Ana's later change to the row, written
// into Bea's index by the document, leaves it there.
describe('a tag or a field a member types on a shared row outside Aleph', () => {
  const TIDE = '019b5a10-0000-7000-8000-00000000b021'

  /** The lines of `title`'s heading with `edit` made to them. */
  const inHeading = (title: string, edit: (held: string) => string) => (text: string) => text.replace(headingOf(text, title), edit)

  /** What Bea types on the ferry's heading, and how each member's index and file show whether it is there. */
  const kinds = {
    tag: {
      type: inHeading('Book the ferry', (held) => held.replace('Book the ferry\n', 'Book the ferry  :camping:\n')),
      inIndex: (one: Member) => (one.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(FERRY) as string[]).join(' '),
      inFile: (one: Member) => /Book the ferry[^\n]*:camping:/.test(one.sharedFile(TRIP)),
      word: 'camping',
    },
    'field in its drawer': {
      type: inHeading('Book the ferry', (held) => held.replace(':END:\n', ':mood: calm\n:END:\n')),
      inIndex: fieldsOf,
      inFile: (one: Member) => /\bmood\b/.test(one.sharedFile(TRIP)) && /\bcalm\b/.test(one.sharedFile(TRIP)),
      word: 'mood=calm',
    },
    'field in a Properties outline': {
      type: inHeading('Book the ferry', (held) => {
        const stars = starsOf(held)
        return `${held}${stars}* Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n${stars}** mood\n${stars}*** calm\n`
      }),
      inIndex: fieldsOf,
      inFile: (one: Member) => /\bmood\b/.test(one.sharedFile(TRIP)) && /\bcalm\b/.test(one.sharedFile(TRIP)),
      word: 'mood=calm',
    },
  }

  /** The fields the index holds on the ferry, as `key=value`, a value held by its own node read by its text. */
  function fieldsOf(one: Member): string {
    const rows = one.db
      .prepare(
        `SELECT p.key, COALESCE(NULLIF(p.value, ''), (SELECT group_concat(COALESCE(b.content, v.value)) FROM block_property_values v
           LEFT JOIN blocks b ON b.id = v.ref_block_id WHERE v.property_id = p.id)) AS value
         FROM block_properties p WHERE p.block_id = ? ORDER BY p.key`,
      )
      .all(FERRY) as Array<{ key: string; value: string | null }>
    return rows.map((row) => `${row.key}=${row.value ?? ''}`).join(' ')
  }

  /** What Ana changes of the ferry, and what Bea's index holds once it reaches her. */
  const changes = {
    'its text': {
      make: (a: Member) => {
        a.window(TRIP).type(FERRY, 0, 'Now: ')
      },
      reached: (b: Member) => b.text(FERRY) === 'Now: Book the ferry',
    },
    'its place': {
      make: (a: Member) => {
        const place = a.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(FERRY) as string
        movePlacement(a.ctx, place, TRIP, positionAfterLast(a.db, TRIP))
      },
      reached: (b: Member) => under(b, TRIP).at(-1) === 'Book the ferry',
    },
    'a child under it': {
      make: (a: Member) => {
        createBlock(a.ctx, 'Check the tide', null, FERRY, positionAfterLast(a.db, FERRY), { id: TIDE })
      },
      reached: (b: Member) => under(b, FERRY).includes('Check the tide'),
    },
  }

  for (const [kind, typed] of Object.entries(kinds))
    for (const [change, made] of Object.entries(changes))
      it(`a ${kind} Bea types on a shared row stays hers when Ana changes ${change}`, async () => {
        const { a, b } = await pair()
        editOutside(b, typed.type)
        await b.service.idle()
        expect(typed.inIndex(b)).toContain(typed.word)
        expect(typed.inFile(b)).toBe(true)
        // The ferry's heading in Bea's file is no row of the node's: the Properties heading and its lines make none.
        expect(under(b, FERRY)).toEqual([])
        await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP)).catch(() => undefined)
        expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))

        made.make(a)
        await until(`Bea’s index holds Ana’s change of ${change}`, () => made.reached(b))
        await a.service.idle()
        await b.service.idle()
        expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
        expect(typed.inIndex(b)).toContain(typed.word)
        expect(typed.inFile(b)).toBe(true)
        expect(typed.inIndex(a)).not.toContain(typed.word.split('=')[0])
        expect(typed.inFile(a)).toBe(false)
        expect(a.notes).toEqual([])
        expect(b.notes).toEqual([])
      }, 60_000)
})
