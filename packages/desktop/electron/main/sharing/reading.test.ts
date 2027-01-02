// The copy a page reads through a link that lets people edit (docs/plans/network-2-links.md, R9), made by the computer
// that typed last, over the real relay and the real instance, and opened as a browser with nothing but the link opens
// it. The tests' timer passes a minute in little more than a second. Every name is invented.

import { linkPartOf } from '@aleph/identity'
import { makeLinkRead, openReading } from '@aleph/identity/browser'
import { parseLinkPart, type LinkReading } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { ana, bea } from '../../../../relay/src/test-support/parties.js'
import type { LiveNode } from './node.js'
import { live, person } from './test-endings.js'
import { again, client, decide, linkEdit, opensNow, scene, seedOf, shared, startLinkScene } from './test-link.js'
import { MAPS, NOTES, TRIP, TRIP_WORKSPACE, until, type Member } from './test-support.js'

startLinkScene()

/** The copy someone with link `number` reads from the relay, or why they read none: the relay's status, or the browser's reason. */
async function read(node: LiveNode, number = 1): Promise<LinkReading | string> {
  const part = parseLinkPart(linkPartOf(seedOf(node), number))
  const found = await client().readLink({ params: { person: ana.key, node: TRIP } })
  if (part === null || !found.ok) return 'no link'
  const { open, answer } = found.value
  if (answer.opens !== 'live') return answer.opens
  const body = JSON.stringify(await makeLinkRead(answer, part.secret, Date.now()))
  const handed = await fetch(`${answer.relay.replace('ws', 'http')}/reading`, { method: 'POST', body })
  if (!handed.ok) return String(handed.status)
  const check = await openReading({ open, answer }, await handed.json(), part.secret)
  return check.ok ? check.reading : check.reason
}
const textsOf = (reading: LinkReading | string): string[] => (typeof reading === 'string' ? [reading] : reading.blocks.map(({ content }) => content))
const nameOf = (reading: LinkReading | string): string => (typeof reading === 'string' ? reading : (reading.card?.profile.name ?? 'no name'))

/** The link's copy holds `words`, and is from the Aleph of `name`. */
const shows = (node: LiveNode, words: string, name: string): Promise<void> =>
  until(`the copy from ${name} holds “${words}”`, async () => {
    const reading = await read(node)
    return textsOf(reading).join('\n').includes(words) && nameOf(reading) === name
  })

/** Ana's trip plan, which whoever has link 1 may edit, once the link opens it. */
async function opened(text = TRIP_WORKSPACE): Promise<Member> {
  const a = await shared({ text })
  decide(live(a), linkEdit(live(a), 1))
  await until('the link opens the node', () => opensNow(live(a), 1))
  return a
}

/** Bea joined to Ana's trip plan, and may edit it. */
async function withBea(a: Member): Promise<Member> {
  const b = person(scene, 'bea')
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined && live(b).caughtUp && live(b).state.pending.length === 0)
  return b
}

describe('the copy a link that edits shows', () => {
  it('is left as the link opens, and again by whoever typed last, with every computer off', async () => {
    const a = await opened()
    await shows(live(a), 'The harbour map', 'Ana Lima')
    const b = await withBea(a)
    b.window(TRIP).type(MAPS, 0, 'Folded: ')
    await shows(live(a), 'Folded: The harbour map', 'Bea Sousa')
    await until('Ana’s computer has the words, and owes nothing', () => a.text(MAPS)?.startsWith('Folded') === true && live(a).state.reading_owed === undefined)
    a.offline()
    b.offline()
    const reading = await read(live(a))
    expect(textsOf(reading)).toEqual(['Trip plan', 'Book the ferry', 'Pack the maps', 'Folded: The harbour map'])
    expect(typeof reading === 'string' ? [] : reading.blocks.map(({ author }) => author)).toEqual([bea.key, bea.key, bea.key, bea.key])
    expect(await read(live(a), 2)).toBe('404')
  })

  it('holds no private node, by its rows or by its name', async () => {
    // A node of Ana's own, named by a link in the ferry's row and placed under the trip plan.
    const named = `[[id:${NOTES}][What Ana paid]]`
    const text = TRIP_WORKSPACE.replace('Book the ferry', `Book the ferry, ${named}`).replace('*** Notes', `**** ${named}\n*** What Ana paid`)
    const a = await opened(text)
    expect(a.db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(NOTES, TRIP)).toBeDefined()
    a.window(TRIP).type(MAPS, 0, 'Folded: ')
    await shows(live(a), 'Folded', 'Ana Lima')
    const reading = await read(live(a))
    expect(JSON.stringify(reading)).not.toMatch(/What Ana paid/)
    expect(JSON.stringify(reading)).not.toContain(NOTES)
    expect(textsOf(reading)).toContain('Book the ferry, private node')
  })

  it('is made anew after a reset, which the old link opens nothing of', async () => {
    const a = await opened()
    await shows(live(a), 'The harbour map', 'Ana Lima')
    decide(live(a), linkEdit(live(a), 2))
    await until('the new link shows the node', async () => textsOf(await read(live(a), 2)).includes('The harbour map'))
    expect(await read(live(a), 1)).not.toMatchObject({ v: 1 })
  })

  it('that a stop left owed is made at the next start', async () => {
    const a = await opened()
    await shows(live(a), 'The harbour map', 'Ana Lima')
    a.window(TRIP).type(MAPS, 0, 'Folded: ')
    await until('the relay has the words', () => live(a).state.reading_owed !== undefined)
    const next = await again(a)
    await shows(live(next), 'Folded', 'Ana Lima')
    await until('nothing is owed', () => live(next).state.reading_owed === undefined)
    expect(live(next).state.pending).toEqual([])
  })

  it('is made for no other audience', async () => {
    const a = await shared()
    a.window(TRIP).type(MAPS, 0, 'Folded: ')
    await until('the relay has the words', () => live(a).state.sent !== undefined && a.text(MAPS)?.startsWith('Folded') === true)
    expect(live(a).state.reading_owed).toBeUndefined()
    expect(scene.relay.store.reading(live(a).room)).toBeUndefined()
  })
})
