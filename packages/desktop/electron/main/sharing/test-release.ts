// What the tests of a release for a link share (`link-release.test.ts`, `link-behind.test.ts`): Ana's nodes as the
// publishing service reads them, the release someone with nothing but the link reads, and Ana typing. Every name is invented.

import { isRoomOf, linkKeysOf, linkPartOf, nodeLinkOf, openLinkRelease, type AudienceInput } from '@aleph/identity'
import { parseLinkPart, type LinkAnswer, type LinkRelease, type PublishFailure } from '@aleph/shared'
import { ana } from '../../../../relay/src/test-support/parties.js'
import { readNode } from '../published/plan.js'
import type { PublicNodes } from './audience.js'
import type { LinkDeps } from './link-instance.js'
import type { LiveNode } from './node.js'
import { live } from './test-endings.js'
import { answers, client, scene, seedOf, send, shared } from './test-link.js'
import { MAPS, TRIP, until, type Member, type MemberOptions } from './test-support.js'

/** Ana's public nodes as the publishing service reads them, from the workspace of the computer `of` names. `made` counts the releases read. */
export function reading(of: () => Member): PublicNodes & { made: number; refuses: PublishFailure | null } {
  const notes = {
    made: 0,
    refuses: null as PublishFailure | null,
    on: () => null,
    read: () => Promise.resolve(null),
    release: async (node: string) => {
      notes.made += 1
      if (notes.refuses !== null) return { ok: false as const, reason: notes.refuses }
      const known = { author: ana.key, isPublished: () => false, publishedAt: Date.now(), touched: () => false }
      const read = await readNode(() => of().ctx, node, known)
      return read.ok ? { ok: true as const, value: read.value.bodies } : read
    },
  }
  return notes
}

export type Notes = ReturnType<typeof reading>

/** Ana's trip plan shared from their desktop, which can release it. */
export async function sharedWith(options: Partial<MemberOptions> = {}): Promise<{ a: Member; notes: Notes }> {
  const at: { one?: Member } = {}
  const notes = reading(() => {
    if (at.one === undefined) throw new Error('the desktop isn’t there yet')
    return at.one
  })
  at.one = await shared({ publicNodes: notes, ...options })
  return { a: at.one, notes }
}

export const linkView = (node: LiveNode, number: number): AudienceInput => ({ audience: 'link-view', link: nodeLinkOf(seedOf(node), number) })

/** What the instance serves of the node's link, and its release's bytes where it has one. */
export async function there(): Promise<{ answer: LinkAnswer; sealed: Uint8Array | null } | null> {
  const params = { person: ana.key, node: TRIP }
  const found = await client().readLink({ params })
  if (!found.ok) return null
  const bytes = await client().readLinkRelease({ params })
  return { answer: found.value.answer, sealed: bytes.ok ? new Uint8Array(Buffer.from(bytes.value.sealed, 'base64')) : null }
}

/** The release someone with link number `number` reads, or why they read none. */
export async function read(node: LiveNode, number = 1): Promise<LinkRelease | string> {
  const params = { person: ana.key, node: TRIP }
  const found = await client().readLink({ params })
  if (!found.ok) return found.code
  const { open, answer } = found.value
  const part = parseLinkPart(linkPartOf(seedOf(node), number))
  const bytes = await client().readLinkRelease({ params })
  if (part === null || !isRoomOf(part, open.issuer) || answer.opens !== 'release' || !bytes.ok) return answer.opens
  const sealed = new Uint8Array(Buffer.from(bytes.value.sealed, 'base64'))
  const check = await openLinkRelease({ open, answer, sealed, under: linkKeysOf(part.secret, open.issuer).release })
  return check.ok ? check.release : check.reason
}
export const textsOf = (release: LinkRelease | string): string[] => (typeof release === 'string' ? [release] : release.blocks.map(({ content }) => content))
export const numberOf = (release: LinkRelease | string): number | string => (typeof release === 'string' ? release : release.number)

/** The link opens release `number`, and this computer has said so in the log and owes nothing. */
export const settled = async (one: Member, number: number, link = 1): Promise<void> => {
  await until(`the link opens release ${String(number)}`, async () => numberOf(await read(live(one), link)) === number)
  await until('the log says so', () => live(one).state.pending.length === 0 && answers(live(one)).at(-1) === 'release')
  await live(one).idle()
}

export const depsOf = (notes: Notes): LinkDeps => ({ people: { home: () => scene.server.domain, held: () => true, fetch: send }, publicNodes: notes })

/** Ana types at the start of the maps' row, and their index has it. */
export async function typesInMaps(a: Member, words: string): Promise<void> {
  a.window(TRIP).type(MAPS, 0, words)
  await until('the index has the words', () => a.text(MAPS)?.startsWith(words) === true)
}
