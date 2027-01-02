// The rows of a public node that differ from its release only because a node
// they mention went public, or stopped being public, since (backlog #2223). A
// mention travels as a link while its node is public and as plain text
// otherwise, so the person edited nothing, and the Share window says which
// node it was.
//
// The instance's list holds a fingerprint of each row and not its text. So
// each changed row that names other nodes is made again as it would have been
// with one of them, then two and more, on the other side: a fingerprint equal
// to the instance's proves that they are the whole difference. A row edited as
// well matches nothing and stays an ordinary change. The tries are counted,
// for each row and for the call, so a row of many links costs no more than
// one of a few. It writes nothing.

import { fingerprintOf, publishedBlock } from '@aleph/identity'
import type { PublicKeyHex, PublishedBlock } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import type { Ctx } from '../services/context.js'
import { markOf } from '../services/published-mark.js'
import { tagColorsByName } from '../services/tag-colors.js'
import { apart, someoneElses } from './apart.js'
import { heldAs } from './diff.js'
import { nodeName } from './node-name.js'
import { rowInput } from './row-input.js'
import type { Receipt } from './store.js'
import { eachInUnits } from './units.js'

/** How many ways one row is made again, and how many a call makes, before the rest stay ordinary changes. */
const TRIES_A_ROW = 128
const TRIES = 4000

/** What changed by mentions alone: how many rows, and the names of the nodes behind it, each once. */
export interface MentionChanges {
  rows: number
  opened: string[]
  closed: string[]
}

interface Call {
  /** The open workspace, asked again at each row: a reload builds another index between two of them. */
  getCtx: () => Ctx | null
  root: string
  author: PublicKeyHex
  /** Every block the walk reached. */
  members: ReadonlySet<string>
  isPublished: (id: string) => boolean
}

/** Every group of `items`, the smaller first. */
function* groups<T>(items: readonly T[]): Generator<readonly T[]> {
  const ofSize = function* (size: number, from: number): Generator<T[]> {
    if (size === 0) {
      yield []
      return
    }
    for (const [i, item] of items.entries()) if (i >= from) for (const rest of ofSize(size - 1, i + 1)) yield [item, ...rest]
  }
  for (let size = 1; size <= items.length; size++) yield* ofSize(size, 0)
}

/** The name of node `id`, '' for one the notes don't hold. */
const nameOf = (db: Database, id: string): string => {
  const mark = markOf(db, id)
  return mark === null ? '' : nodeName(db, id, mark.content)
}

/** The rows among `changed` whose mentions are their whole difference from `receipts`, and the nodes they mention. */
export async function mentionChanges(call: Call, changed: readonly PublishedBlock[], receipts: ReadonlyMap<string, Receipt>): Promise<MentionChanges> {
  const { getCtx, root, author, members, isPublished } = call
  const ctx = getCtx()
  if (ctx === null) return { rows: 0, opened: [], closed: [] }
  const { db } = ctx
  const colors = tagColorsByName(db)
  const isPublic = (id: string): boolean => members.has(id) || (isPublished(id) && !apart(db, root, id))
  const opened = new Map<string, string>()
  const closed = new Map<string, string>()
  let rows = 0
  let left = TRIES

  /** `body`'s row, made with the nodes of `flipped` on the other side, and the nodes it asks about. */
  const made = (body: PublishedBlock, flipped: ReadonlySet<string>): { body: PublishedBlock; asked: Set<string> } => {
    const asked = new Set<string>()
    const { input } = rowInput(ctx, body.id, {
      author,
      isPublic: (id) => {
        asked.add(id)
        return isPublic(id) !== flipped.has(id)
      },
      children: body.children ?? [],
      colors,
      publishedAt: 0,
    })
    return { body: publishedBlock(input), asked }
  }
  /** Whether a node could be why: one public now, as the instance holds it, or one of the person's own that isn't. */
  const canBeWhy = (id: string): boolean => (isPublic(id) ? isPublished(id) : !isPublished(id) && !someoneElses(db, id)) && nameOf(db, id) !== ''

  const replaced = (): boolean => getCtx()?.db !== db
  await eachInUnits(changed, (body) => {
    if (replaced()) return
    const held = receipts.get(body.id)
    if (held === undefined || left <= 0 || markOf(db, body.id) === null) return
    const why = [...made(body, new Set()).asked].filter(canBeWhy)
    let tries = Math.min(TRIES_A_ROW, left)
    for (const group of groups(why)) {
      if (tries-- <= 0) return
      left -= 1
      if (fingerprintOf(heldAs(made(body, new Set(group)).body, held)) !== held.fingerprint) continue
      rows += 1
      for (const id of group) (isPublic(id) ? opened : closed).set(id, nameOf(db, id))
      return
    }
  })
  // The rows of an index that was replaced midway stay ordinary changes: the window asks again once it hears of the new one.
  return replaced() ? { rows: 0, opened: [], closed: [] } : { rows, opened: [...opened.values()], closed: [...closed.values()] }
}
