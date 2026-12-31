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
