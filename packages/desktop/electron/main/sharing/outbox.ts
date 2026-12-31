// The control documents this computer signed for a room it no longer holds a node of (docs/plans/shared-node.md, SN4
// step 3): a member's leave, and the removals an owner signs to stop sharing a node. The node goes from the computer at
// once, so what its relay is still owed is kept here, in a file beside the nodes' folders in app data, and sent when the
// relay is reached, at this start or a later one. The documents are signed already and hold no key.
//
// A document the relay answers, with yes or with a refusal it would repeat, leaves the file. One with no answer
// (the line dropped, the service stopped) stays for the next try.
//
// A stop of a node's sharing also says here what this computer still has to do to the node (`stop`), written with the
// removals and taken out once the index and the node's files changed. A computer that stopped in between finds it at
// its next start and finishes (`endings.ts`).
//
// A stop the window shows its Undo notice for is held (`held`): its documents stay in the file, unsent, and the
// node's files in app data stay with them, until the notice closes, its time is long past, Aleph quits or the next
// start comes (`held-stop.ts`). An Undo meanwhile takes the entry out whole, and nothing of it was ever sent.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PublicKeyHex, RoomControl } from '@aleph/shared'
import { writeStaged } from '../identity/store.js'
import type { RelayClient } from './relay-client.js'

/** What one room's relay is owed, in the order to send. */
export interface Owed {
  relay: string
  room: PublicKeyHex
  controls: RoomControl[]
  /** The node whose sharing this computer is stopping, and whether it goes to the Trash; absent once that is done, and for a leave. */
  stop?: { node: string; trash: boolean }
  /** For a held stop: the time, in ms since the epoch, by which it goes at the latest. Nothing of the entry is sent until then. */
  held?: number
}

/** What the file keeps of `kept`: the rooms still owed a document, or a stop to finish. */
function write(dir: string, kept: readonly Owed[]): void {
  const lasting = kept.filter((owed) => owed.controls.length > 0 || owed.stop !== undefined)
  writeStaged(join(dir, 'shared'), 'outbox.json', `${JSON.stringify(lasting)}\n`)
}

const fileOf = (indexDir: string): string => join(indexDir, 'shared', 'outbox.json')

/** An entry whose documents may go: one that no Undo notice holds. */
const free = (owed: Owed): boolean => owed.held === undefined

const isOwed = (entry: unknown): entry is Owed => {
  const held = entry as Partial<Owed> | null
  return typeof held === 'object' && held !== null && typeof held.relay === 'string' && typeof held.room === 'string' && Array.isArray(held.controls)
}

function readOwed(indexDir: string): Owed[] {
  if (!existsSync(fileOf(indexDir))) return []
  try {
    const json = JSON.parse(readFileSync(fileOf(indexDir), 'utf8')) as unknown
    return Array.isArray(json) ? json.filter(isOwed) : []
  } catch {
    // why: a file that isn't JSON holds nothing to send; the parser's message is dropped.
    return []
  }
}

export interface OutboxHost {
  /** The open workspace's folder in app data, null with none open. */
  indexDir: () => string | null
  client: (relay: string) => RelayClient
  note: (what: string, code: string) => void
}

export class Outbox {
  /** The rooms a pass is sending for now: one at a time for each. */
  private readonly sending = new Set<string>()

  constructor(private readonly host: OutboxHost) {}

  /** Keeps `owed` and sends it, or holds it. Nothing is kept for a room owed nothing, with no stop to finish. A held one is kept apart, so an Undo takes it out alone. */
  add(owed: Owed): void {
    const dir = this.host.indexDir()
    if (dir === null || (owed.controls.length === 0 && owed.stop === undefined)) return
    const kept = readOwed(dir)
    const had = free(owed) ? kept.find((entry) => free(entry) && entry.room === owed.room && entry.relay === owed.relay) : undefined
    if (had === undefined) kept.push(owed)
    else {
      had.controls.push(...owed.controls)
      if (owed.stop !== undefined) had.stop = owed.stop
    }
    write(dir, kept)
    this.start()
  }

  /** The stops this computer began and hasn't finished, each with its node. */
  stops(): Array<{ node: string; trash: boolean }> {
    const dir = this.host.indexDir()
    return dir === null ? [] : readOwed(dir).flatMap((entry) => (entry.stop === undefined ? [] : [entry.stop]))
  }

  /** The stop of `node` is done on this computer, and held no more: what its relay is owed stays until sent (`start`). */
  finished(node: string): void {
    const dir = this.host.indexDir()
    if (dir === null) return
    const kept = readOwed(dir)
    if (!kept.some((entry) => entry.stop?.node === node)) return
    write(
      dir,
      kept.map((entry) => (entry.stop?.node === node ? { relay: entry.relay, room: entry.room, controls: entry.controls } : entry)),
    )
  }

  /** The held stops, each with its node and the time it goes by. */
  held(): Array<{ node: string; until: number }> {
    const dir = this.host.indexDir()
    if (dir === null) return []
    return readOwed(dir).flatMap(({ stop, held }) => (stop === undefined || held === undefined ? [] : [{ node: stop.node, until: held }]))
  }

  /** The held stop of `node` taken out whole, as an Undo inside its notice does: false where none is held, since it went. */
  takeBack(node: string): boolean {
    const dir = this.host.indexDir()
    if (dir === null) return false
    const kept = readOwed(dir)
    const at = kept.findIndex((entry) => entry.held !== undefined && entry.stop?.node === node)
    if (at === -1) return false
    kept.splice(at, 1)
    write(dir, kept)
    return true
  }

  /** How many documents wait for a relay, and stops to be finished. */
  count(): number {
    const dir = this.host.indexDir()
    return dir === null ? 0 : readOwed(dir).reduce((sum, entry) => sum + entry.controls.length + (entry.stop === undefined ? 0 : 1), 0)
  }

  /** Whether something waits for `relay`, so its line stays up. */
  uses(relay: string): boolean {
    const dir = this.host.indexDir()
    return dir !== null && readOwed(dir).some((entry) => entry.relay === relay)
  }

  /** Whether something waits to be sent to `room`. */
  owes(room: string): boolean {
    const dir = this.host.indexDir()
    return dir !== null && readOwed(dir).some((entry) => entry.room === room)
  }

  /** Sends what is kept, a room at a time: at a start, and when something is added. */
  start(): void {
    const dir = this.host.indexDir()
    if (dir === null) return
    for (const { relay, room, controls } of readOwed(dir).filter(free)) {
      if (controls.length === 0 || this.sending.has(room)) continue
      this.sending.add(room)
      void this.send(dir, relay, room)
        .catch((error: unknown) => {
          this.host.note('outbox', error instanceof Error ? error.name : 'failed')
        })
        .finally(() => this.sending.delete(room))
    }
  }

  /** Sends `room`'s documents in order, each after the relay answered the one before, and takes each answered one out of the file. */
  private async send(dir: string, relay: string, room: PublicKeyHex): Promise<void> {
    const client = this.host.client(relay)
    client.start()
    for (;;) {
      const entry = readOwed(dir).find((held) => free(held) && held.room === room && held.relay === relay)
      const control = entry?.controls[0]
      if (control === undefined) return
      const answer = await client.request({ type: 'put-control', room, control })
      // No answer, or one about the line and not the document: it stays for the next start.
      if (!answer.ok && (answer.code === 'closed' || answer.code === 'internal' || answer.code === 'no-hello')) return
      if (!answer.ok) this.host.note('outbox', answer.code)
      // The folder may be another workspace's by now: the file read is the one this pass began with.
      const kept = readOwed(dir)
      const held = kept.find((owed) => free(owed) && owed.room === room && owed.relay === relay)
      if (held === undefined) return
      held.controls.shift()
      write(dir, kept)
    }
  }
}
