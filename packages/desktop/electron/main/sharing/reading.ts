// The copy of a shared node that its private link shows in a browser while the link lets people edit
// (docs/plans/network-2-links.md, 2b, The reading copy; docs/formats/shared-node.md). The computer that typed last
// leaves it at the relay, sealed as a record is, when nothing was typed for a minute, and the computer that started a
// new epoch, or said anew who can open the node, leaves one at once, since the relay dropped the last.
//
//   this computer's record was taken    it owes a copy, due a minute after the last of them
//   another computer's record came      that computer owes it from there on
//   the line dropped, or Aleph stopped  what is owed is in the node's state, and goes a minute after the log is whole
//
// The copy holds what the room holds of each row and nothing else this index knows: its text, its kind and the rows
// under it. A tag, a field or a private node that this person alone has there stays out of it, and a link to a node
// outside the shared one reads as it does for the others in the room.

import { canonicalJson, packLinkReading, publishedBlock } from '@aleph/identity'
import { CODE_KIND, dateLabelOfId, PRIVATE_NODE_LABEL, stampOf, withoutFileLinks, withoutLinksTo } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { eachInUnits } from '../published/units.js'
import type { LiveNode } from './node.js'

/** How long nothing is typed before the copy is made. */
const READING_WAIT_MS = 60_000

/** What cancels the wait of each node that owes a copy. */
const waiting = new WeakMap<LiveNode, () => void>()

const opensForEdits = (node: LiveNode): boolean => node.roster()?.audience?.audience === 'link-edit'

/** The node owes a copy of what the room held at its record `n`, due in `ms`. */
function owe(node: LiveNode, n: number, ms: number): void {
  node.state.reading_owed = n
  node.saveSoon()
  schedule(node, ms)
}

function schedule(node: LiveNode, ms: number): void {
  waiting.get(node)?.()
  waiting.set(
    node,
    node.host.wait(ms, () => {
      waiting.delete(node)
      // why: a copy that couldn't be made is still owed, and the note names the error's kind alone.
      make(node).catch((error: unknown) => {
        node.host.note('reading', error instanceof Error ? error.name : 'failed')
      })
    }),
  )
}

/** The relay took this computer's record number `n`. */
export function typed(node: LiveNode, n: number): void {
  if (opensForEdits(node)) owe(node, n, READING_WAIT_MS)
}

/** The relay took an epoch this computer started, or its word on who can open the node: the relay holds no copy now. */
export function dropped(node: LiveNode): void {
  if (opensForEdits(node)) owe(node, node.seen, 0)
}

/** Another computer's record number `n` was taken: it typed last, and the copy is that computer's to make. */
export function overtaken(node: LiveNode, n: number): void {
  const { state } = node
  if (state.reading_owed === undefined || n <= state.reading_owed) return
  delete state.reading_owed
  node.saveSoon()
  waiting.get(node)?.()
  waiting.delete(node)
}

/** The room's log is whole on a line that is up: a copy still owed is waited for again. */
export function resumeReading(node: LiveNode): void {
  if (node.state.reading_owed !== undefined && !waiting.has(node)) schedule(node, READING_WAIT_MS)
}

/** The rows under a block, in the list's order, with none in the Trash. */
const ROWS_UNDER = `SELECT p.block_id FROM placements p JOIN shared_blocks s ON s.block_id = p.block_id AND s.node_id = @node
  WHERE p.parent_id = @id AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = p.block_id) ORDER BY p.position, p.rowid`

interface BlockRow {
  content: string
  kind: string | null
  created_at: number
  updated_at: number
}

/** The node's rows as canonical JSON, the node's first, each once, in the outline's order: what the room holds of them, as blocks of this person's. */
async function rowsOf(node: LiveNode, at: number): Promise<string[]> {
  const { id: root, host } = node
  const author = host.actor.person
  const ofNode = (id: string): boolean => statement(host.ctx().db, 'SELECT 1 FROM shared_blocks WHERE block_id = ? AND node_id = ?').get(id, root) !== undefined
  const shown = (content: string): string =>
    withoutFileLinks(
      withoutLinksTo(content, (id) => !ofNode(id) && (dateLabelOfId(id) ?? PRIVATE_NODE_LABEL)),
      () => undefined,
    )
  const met = new Set([root])
  /** Each row met for the first time, with the rows under it. */
  const walk = function* (): Generator<{ id: string; children: string[] }> {
    const left = [root]
    for (let id = left.pop(); id !== undefined; id = left.pop()) {
      const children = [...new Set(statement(host.ctx().db, ROWS_UNDER, { pluck: true }).all({ node: root, id }) as string[])]
      yield { id, children }
      const first = children.filter((row) => !met.has(row))
      for (const row of first) met.add(row)
      left.push(...first.reverse())
    }
  }
  const blocks: string[] = []
  // The index is read a piece at a time, and a write may land between two of them: this computer's own asks for another copy, and another's brings theirs.
  await eachInUnits(walk(), ({ id, children }) => {
    const row = statement(host.ctx().db, 'SELECT content, kind, created_at, updated_at FROM blocks WHERE id = ?').get(id) as BlockRow | undefined
    if (row === undefined) return
    const content = row.kind === CODE_KIND ? row.content : shown(row.content)
    const stamps = { createdAt: row.created_at, updatedAt: row.updated_at, publishedAt: at }
    blocks.push(canonicalJson(publishedBlock({ id, author, content, kind: row.kind, children, ...stamps })))
  })
  return blocks
}

/** Makes the copy the node owes and leaves it at the relay. It stays owed where the relay can't be reached. */
async function make(node: LiveNode): Promise<void> {
  const { state, host } = node
  const owed = state.reading_owed
  const client = host.client(state.relay)
  // Read at each step, since a stop may come while the last one ran.
  const stopped = (): boolean => node.closed
  if (owed === undefined || stopped() || !node.caughtUp || !client.online) return
  if (opensForEdits(node) && node.writing() !== null) {
    const at = host.clock()
    const card = host.actor.card()
    const bytes = await packLinkReading({ made_at: stampOf(at), ...(card === null ? {} : { card }) }, await rowsOf(node, at))
    const writing = node.writing()
    if (stopped() || writing === null) return
    const { signed, sealed } = await host.actor.sealReading({ room: node.room, author: host.actor.person, epoch: writing.epoch, bytes }, writing.key)
    // A node that stopped meanwhile wiped the key the copy was sealed under.
    if (stopped()) return
    const answer = await client.request({ type: 'put-reading', room: node.room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') })
    if (!answer.ok && answer.code === 'closed') return
    // One refused is refused again at every try: the next record typed here owes another.
    if (!answer.ok) host.note('reading', answer.code)
  }
  await node.enqueue(() => {
    if (state.reading_owed !== owed) return
    delete state.reading_owed
    node.saveSoon()
  })
}
