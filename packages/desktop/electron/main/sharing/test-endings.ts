// The people of the tests of a shared node's endings (docs/plans/shared-node.md, SN4 step 3): Ana shares the trip
// plan, Bea and Cai join it by a link each, and a test then takes someone out, has someone leave, or stops sharing.
// Every name and text is invented.

import { expect } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import type { TestRelay } from '../../../../relay/src/test-support/relay.js'
import type { Actor } from '../identity/actor.js'
import type { LiveNode } from './node.js'
import { EMPTY_WORKSPACE, MAPS, TRIP, TRIP_WORKSPACE, documentOf, member, testActor, until, type Member, type MemberOptions } from './test-support.js'

type Who = 'ana' | 'bea' | 'cai'

const ACTORS: Record<Who, () => Actor> = {
  ana: () => testActor(ana, anaDesktop, 'Ana Lima'),
  bea: () => testActor(bea, beaLaptop, 'Bea Sousa'),
  cai: () => testActor(cai, caiLaptop, 'Cai Reis'),
}

/** What a test's people are made with: the relay, the folders to remove, and the list the test closes. */
export interface Scene {
  relay: TestRelay
  roots: string[]
  members: Member[]
}

/** One person's computer, on the scene's relay. */
export function person(scene: Scene, who: Who, options: Partial<MemberOptions> = {}): Member {
  const made = member({
    actor: ACTORS[who](),
    relay: scene.relay.address,
    text: who === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots: scene.roots,
    ...options,
  })
  scene.members.push(made)
  return made
}

/** `who` joined to Ana's trip plan by a link of their own, holding the same document, and placed it last on their Home. */
async function joined(scene: Scene, a: Member, who: Who, count: number): Promise<Member> {
  const b = person(scene, who)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until(`${who}’s index holds the node`, () => b.text(MAPS) !== undefined)
  // It lands in Network alone (docs/plans/network.md, rule 13): each places it in their outline, as the cases here need.
  b.place(TRIP)
  await until(`${who} and Ana see ${String(count)} members`, () => membersOf(a) === count && membersOf(b) === count)
  await until(`${who}’s document is Ana’s`, () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return b
}

/** Ana with the trip plan shared, and Bea and Cai joined to it. Ana's computer is made with `options`. */
export async function trio(scene: Scene, options: Partial<MemberOptions> = {}): Promise<{ a: Member; b: Member; c: Member }> {
  const a = person(scene, 'ana', options)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const b = await joined(scene, a, 'bea', 2)
  const c = await joined(scene, a, 'cai', 3)
  await until('Bea sees three members', () => membersOf(b) === 3)
  return { a, b, c }
}

/** The same computer started again over its workspace, in place of `one`. */
export async function startedAgain(scene: Scene, one: Member): Promise<Member> {
  const workspace = { root: one.root, folder: one.folder, indexDir: one.indexDir, db: one.db, ctx: one.ctx }
  await one.service.stop()
  scene.members.splice(scene.members.indexOf(one), 1)
  const again = member({ actor: one.actor, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
  scene.members.push(again)
  await again.service.settle()
  return again
}

/** The live node a member's service holds of the trip plan. */
export function live(one: Member): LiveNode {
  const node = one.service.peek(TRIP)
  if (node === null) throw new Error('the member holds no live node of the trip plan')
  return node
}

/** How many members the trip plan has, as `one`'s roster reads now; 0 where the node isn't live. */
export const membersOf = (one: Member): number => one.service.peek(TRIP)?.roster()?.members.length ?? 0

/** How the index holds the trip plan on `one`'s computer: its state and this person's role, null where it isn't shared. */
export const heldAs = (one: Member): { state: string; role: string | null } | null =>
  (one.db.prepare('SELECT state, role FROM shared_nodes WHERE node_id = ?').get(TRIP) as { state: string; role: string | null } | undefined) ?? null

/** The room's control documents as the relay stores them, in order. */
export function controlsOf(scene: Scene, room: string): Array<Record<string, unknown>> {
  return scene.relay.store.controls(room, 0).map((held) => JSON.parse(new TextDecoder().decode(held.document)) as Record<string, unknown>)
}

/** What each of the room's control documents is, in the relay's order: its purpose, a device-signed one's among them. */
export const purposesOf = (scene: Scene, room: string): string[] =>
  controlsOf(scene, room).map((doc) => {
    if (typeof doc['purpose'] === 'string') return doc['purpose']
    if (doc['wrap'] !== undefined) return 'wrap'
    return doc['accept'] === undefined ? 'member-leave' : 'member-accept'
  })

/**
 * The root of the copy `one` keeps of the trip plan once it ended for them (docs/plans/kept-copy.md): a node of
 * their own named Trip plan under another id. Null while the node is live, marked or held in any way, and where
 * they keep none.
 */
export function keptCopyOf(one: Member): string | null {
  if (one.service.peek(TRIP) !== null || heldAs(one) !== null || one.text(TRIP) !== undefined) return null
  const ids = one.db.prepare("SELECT id FROM blocks WHERE content = 'Trip plan' AND id NOT IN (SELECT block_id FROM shared_blocks)").pluck().all() as string[]
  return ids.length === 1 ? (ids[0] ?? null) : null
}
