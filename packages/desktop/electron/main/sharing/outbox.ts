// The control documents this computer signed for a room it no longer holds a node of (docs/plans/shared-node.md, SN4
// step 3): a member's leave, and the removals an owner signs to stop sharing a node. The node goes from the computer at
// once, so what its relay is still owed is kept here, in a file beside the nodes' folders in app data, and sent when the
// relay is reached, at this start or a later one. The documents are signed already and hold no key.
//
// A document the relay answers, with yes or with a refusal it would repeat, leaves the file. One with no answer
// (the line dropped, the service stopped) stays for the next try.
//
// A removal or a leave the relay took is kept on, as said (`said`), for as long as the workspace is: this computer holds
// no node of that room any more, so nobody else might know of it. A relay put back to an older copy of its database names
// this person in the room again, and is then told again (`sayAgain`, docs/plans/relay-went-back.md).
//
// A stop of a node's sharing also says here what this computer still has to do to the node (`stop`), written with the
// removals and taken out once the index and the node's files changed. A computer that stopped in between finds it at
// its next start and finishes (`endings.ts`).
//
// A stop of a node whose link opened it also leaves the write that closes the link at the owner's instance (`link`),
// signed already. It is sent beside the rest, and again a minute after the instance couldn't be reached.
//
// A stop the window shows its Undo notice for is held (`held`): its documents stay in the file, unsent, and the
// node's files in app data stay with them, until the notice closes, its time is long past, Aleph quits or the next
// start comes (`held-stop.ts`). An Undo meanwhile takes the entry out whole, and nothing of it was ever sent.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LinkKeep, PublicKeyHex, RoomControl } from '@aleph/shared'
import { writeStaged } from '../identity/store.js'
import type { RelayClient, Wait } from './relay-client.js'

/** How long after an instance couldn't be reached it is asked again. */
const AGAIN_MS = 60_000

/** An ending the relay was told of. */
interface Said {
  control: RoomControl
  mark: string | null
}

/** Whether `control` ends somebody's time in a room. */
export const endsTime = (control: RoomControl): boolean => 'leave' in control || ('purpose' in control && control.purpose === 'member-removal')

/** What one room's relay is owed, in the order to send. */
export interface Owed {
  relay: string
  room: PublicKeyHex
  controls: RoomControl[]
  /** The endings the relay holds, each with the mark it stored it under; null for one this computer heard and didn't send. */
  said?: Said[]
  /** The node whose sharing this computer is stopping, and whether it goes to the Trash; absent once that is done, and for a leave. */
  stop?: { node: string; trash: boolean }
  /** The write that closes the node's link at the owner's instance, until the instance answered it. */
  link?: LinkKeep
  /** For a held stop: the time, in ms since the epoch, by which it goes at the latest. Nothing of the entry is sent until then. */
  held?: number
}

/** Whether the relay is still owed a document, or a stop is to be finished. */
const atRelay = (owed: Owed): boolean => owed.controls.length > 0 || owed.stop !== undefined
/** Whether something of `owed` is still to be done: that, or a link to close. */
const open = (owed: Owed): boolean => atRelay(owed) || owed.link !== undefined

/** What the file keeps of `kept`: the rooms still owed a document or a stop to finish, and those with an ending said. */
function write(dir: string, kept: readonly Owed[]): void {
  const lasting = kept.filter((owed) => open(owed) || (owed.said ?? []).length > 0)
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
  /** Sends the owner's instance the write that closes a link. False while it can't be reached. */
  closeLink: (link: LinkKeep) => Promise<boolean>
  wait: Wait
  note: (what: string, code: string) => void
}

export class Outbox {
  /** The rooms a pass is sending for now: one at a time for each. */
  private readonly sending = new Set<string>()
  /** The rooms whose link is being closed at the instance now. */
  private readonly closing = new Set<string>()

  constructor(private readonly host: OutboxHost) {}

  /** Keeps `owed` and sends it, or holds it. Nothing is kept for a room owed nothing, with no stop to finish. A held one is kept apart, so an Undo takes it out alone. */
  add(owed: Owed): void {
    const dir = this.host.indexDir()
    if (dir === null || !open(owed)) return
    const kept = readOwed(dir)
    const had = free(owed) ? kept.find((entry) => free(entry) && entry.room === owed.room && entry.relay === owed.relay) : undefined
    if (had === undefined) kept.push(owed)
    else {
      had.controls.push(...owed.controls)
      if (owed.said !== undefined) had.said = [...(had.said ?? []), ...owed.said]
      if (owed.stop !== undefined) had.stop = owed.stop
      if (owed.link !== undefined) had.link = owed.link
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
      kept.map((entry) => {
        if (entry.stop?.node !== node) return entry
        const { relay, room, controls, said, link } = entry
        return { relay, room, controls, ...(said === undefined ? {} : { said }), ...(link === undefined ? {} : { link }) }
      }),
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

  /** How many documents wait for a relay or an instance, and stops to be finished. */
  count(): number {
    const dir = this.host.indexDir()
    return dir === null
      ? 0
      : readOwed(dir).reduce((sum, entry) => sum + entry.controls.length + (entry.stop === undefined ? 0 : 1) + (entry.link === undefined ? 0 : 1), 0)
  }

  /** Whether something waits for `relay`, so its line stays up. */
  uses(relay: string): boolean {
    const dir = this.host.indexDir()
    return dir !== null && readOwed(dir).some((entry) => atRelay(entry) && entry.relay === relay)
  }

  /** Whether something waits to be sent to `room`. */
  owes(room: string): boolean {
    const dir = this.host.indexDir()
    return dir !== null && readOwed(dir).some((entry) => atRelay(entry) && entry.room === room)
  }

  /** The line to each relay that was told of an ending, brought up once as the workspace opens: one put back to an older copy names this person on it. */
  listen(): void {
    const dir = this.host.indexDir()
    if (dir === null) return
    for (const { relay, said } of readOwed(dir)) if ((said ?? []).length > 0) this.host.client(relay).start()
  }

  /**
   * A relay named this person in `room`, which this computer ended: it is told the endings again. Whether it had lost
   * one, or was told nothing now: its word is then no news. One that holds them all under the marks it gave them
   * lost nothing, so the person was let in again since.
   */
  async sayAgain(relay: string, room: PublicKeyHex): Promise<boolean> {
    const dir = this.host.indexDir()
    const at = (kept: readonly Owed[]): Owed | undefined => kept.find((owed) => free(owed) && owed.room === room && owed.relay === relay)
    const said = dir === null ? [] : (at(readOwed(dir))?.said ?? [])
    if (dir === null || said.length === 0) return false
    const marks = new Map<string, string | null>()
    for (const { control } of said) {
      const answer = await this.host.client(relay).request({ type: 'put-control', room, control })
      if (answer.ok) marks.set(control.sig, answer.mark)
      else if (answer.code === 'closed' || answer.code === 'internal' || answer.code === 'no-hello') return true
      else this.host.note('outbox', answer.code)
    }
    const kept = readOwed(dir)
    const entry = at(kept)
    if (entry !== undefined) {
      entry.said = (entry.said ?? []).map((one) => ({ ...one, mark: marks.get(one.control.sig) ?? one.mark }))
      write(dir, kept)
    }
    return said.some(({ control, mark }) => mark !== null && marks.has(control.sig) && marks.get(control.sig) !== mark)
  }

  /** Sends what is kept, a room at a time: at a start, and when something is added. */
  start(): void {
    const dir = this.host.indexDir()
    if (dir === null) return
    for (const { relay, room, controls, link } of readOwed(dir).filter(free)) {
      if (link !== undefined) this.close(dir, room, link)
      if (controls.length === 0 || this.sending.has(room)) continue
      this.sending.add(room)
      void this.send(dir, relay, room)
        .catch((error: unknown) => {
          this.host.note('outbox', error instanceof Error ? error.name : 'failed')
        })
        .finally(() => this.sending.delete(room))
    }
  }

  /** Closes `room`'s link at the owner's instance, and takes the write out of the file once it answered. */
  private close(dir: string, room: PublicKeyHex, link: LinkKeep): void {
    if (this.closing.has(room)) return
    this.closing.add(room)
    void this.host
      .closeLink(link)
      .catch((error: unknown) => {
        this.host.note('outbox', error instanceof Error ? error.name : 'failed')
        return false
      })
      .then((answered) => {
        this.closing.delete(room)
        if (!answered) {
          this.host.wait(AGAIN_MS, () => {
            this.start()
          })
          return
        }
        write(
          dir,
          readOwed(dir).map((entry) => {
            if (entry.link?.sig !== link.sig) return entry
            const { link: _closed, ...rest } = entry
            return rest
          }),
        )
      })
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
      if (answer.ok && endsTime(control)) held.said = [...(held.said ?? []), { control, mark: answer.mark }]
      write(dir, kept)
    }
  }
}
