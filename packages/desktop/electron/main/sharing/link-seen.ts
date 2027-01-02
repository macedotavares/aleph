// The furthest answer this computer saw for each link it opened (docs/formats/shared-node.md, The link): a node's
// turn, and the number its key gave the answer. An instance that was put back to an older copy, or that keeps a link
// open which its owner closed, answers with less, and is refused. The file is the identity's, in app data, and names
// rooms by their public keys. Nothing is written for an answer that failed a check, so an instance can't fill it.

import type { PublicKeyHex } from '@aleph/shared'
import { readJson, writeJson } from '../identity/store.js'

const SEEN_FILE = 'links.json'
const KEY = /^[0-9a-f]{64}$/u

/** Where an answer stands among those of its room. */
export interface LinkStand {
  turn: number
  seq: number
}

const isStand = (value: unknown): value is LinkStand => {
  const { turn, seq } = (typeof value === 'object' && value !== null ? value : {}) as { turn?: unknown; seq?: unknown }
  return Number.isSafeInteger(turn) && Number.isSafeInteger(seq)
}

function standsIn(json: unknown): Map<PublicKeyHex, LinkStand> {
  const { rooms } = (typeof json === 'object' && json !== null ? json : {}) as { rooms?: unknown }
  if (typeof rooms !== 'object' || rooms === null) return new Map()
  return new Map(Object.entries(rooms).filter((entry): entry is [string, LinkStand] => KEY.test(entry[0]) && isStand(entry[1])))
}

/** Whether the answer standing at `now` is no older than any this computer saw for `room`, which is then kept. */
export function keepsUp(dir: string, room: PublicKeyHex, { turn, seq }: LinkStand): boolean {
  const seen = standsIn(readJson(dir, SEEN_FILE))
  const held = seen.get(room)
  if (held !== undefined && (turn < held.turn || (turn === held.turn && seq < held.seq))) return false
  if (held?.turn !== turn || held.seq !== seq) writeJson(dir, SEEN_FILE, { v: 1, rooms: Object.fromEntries(seen.set(room, { turn, seq })) })
  return true
}
