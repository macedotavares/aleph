// The invitations a block held back (docs/formats/instance-api.md, What Aleph
// does with an inbox). Blocking someone deletes their invitations from this
// person's inbox, so they stop taking places there. Each one is kept here
// first, so that unblocking its sender shows it again as a request, which is
// what the person was promised.
//
// An invitation is kept as the instance held it: signed by its sender's device
// and sealed. Its title and the sender's card stay in the box that only this
// person's computers open, so a held invitation is checked and opened like one
// read from the inbox, and a file someone else wrote here shows nothing.
//
// On this computer they are in the identity's folder in app data
// (`inbox-held.json`), since the inbox is the person's, whichever workspace is
// open. They reach the person's other computers through the open workspace's
// folder, as the block does: `.aleph/inbox-held/` holds one file for each, and
// any computer of theirs writes there, whether or not it writes the org files.
// A file's name says everything that can differ between two computers:
//
//   <address>-<sent>-held.json      the invitation, as JSON
//   <address>-<sent>-answered.json  the person answered it, or its node is here
//
// `<address>` is 32 hex characters of the SHA-256 of the person's key, the
// sender's and the room's, and `<sent>` the 14 digits of the invitation's
// `sent_at`. A name is written once, with one text whoever writes it, so two
// computers that write at once make two files or the same file, and a folder
// sync merges them one by one. For one address the later `sent` holds, and at
// one `sent` the answer holds: an answered invitation never comes back, and a
// file that a later one replaces is removed by whichever computer sees both.
// An answered file is a few bytes with nothing of the invitation in it, and it
// stays, because a computer that was away may still hold the invitation.
//
// One sender's held invitations are bounded here, whatever their instance
// allows: the latest hundred are kept.

import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { checkInboxInvitation } from '@aleph/identity'
import { placeholderOfEntry, type InboxInvitation, type PublicKeyHex } from '@aleph/shared'
import { readJson, writeJson } from '../identity/store.js'
import { hashText } from '../org-file-state.js'
import { readText, writeCopyText } from '../workspace-files.js'
import { SETTINGS_DIR } from '../workspace-settings.js'

const HELD_FILE = 'inbox-held.json'
const HELD_DIR = 'inbox-held'
const NAME = /^([0-9a-f]{32})-(\d{14})-(held|answered)\.json$/u
/** An answered invitation as app data lists it: its address and its `sent`. */
const ANSWERED = /^([0-9a-f]{32})-(\d{14})$/u
/** What an answered file holds: its name says the rest. */
const ANSWERED_TEXT = '{ "v": 1 }\n'
/** The most invitations kept from one sender, the latest first: an instance's own default for one sender's place in its inboxes. */
const MOST_HELD_FROM_ONE = 100

/** One address as this computer holds it: the invitation, or null once it was answered. */
interface Entry {
  /** The digits of the invitation's `sent_at`, which sort as the time does. */
  sent: string
  invitation: InboxInvitation | null
}

export interface HeldHost {
  /** The identity's folder in app data. */
  dir: string
  /** The person this computer acts for. */
  you: PublicKeyHex
  /** The open workspace's folder, null with none open. */
  folder: () => string | null
  note: (what: string, code: string) => void
}

const sentOf = (sentAt: string): string => sentAt.replace(/\D/gu, '')
const nameOf = (address: string, { sent, invitation }: Entry): string => `${address}-${sent}-${invitation === null ? 'answered' : 'held'}.json`
/** Whether `a` holds over `b`: signed later, or the answer to the same one. */
const over = (a: Entry, b: Entry | undefined): boolean =>
  b === undefined || a.sent > b.sent || (a.sent === b.sent && a.invitation === null && b.invitation !== null)

export class InboxHeld {
  private readonly entries = new Map<string, Entry>()
  /** The folder's files that gave no invitation of this person's, each read once a run. */
  private readonly refused = new Set<string>()

  constructor(private readonly host: HeldHost) {
    const json = readJson(host.dir, HELD_FILE)
    const { of, held, answered } = (typeof json === 'object' && json !== null ? json : {}) as { of?: unknown; held?: unknown; answered?: unknown }
    if (of !== host.you) return
    for (const value of Array.isArray(held) ? held : []) {
      const entry = this.entryOf(value)
      if (entry !== null && over(entry[1], this.entries.get(entry[0]))) this.entries.set(...entry)
    }
    for (const value of Array.isArray(answered) ? answered : []) {
      const [, address, sent] = typeof value === 'string' ? (ANSWERED.exec(value) ?? []) : []
      if (address !== undefined && sent !== undefined && over({ sent, invitation: null }, this.entries.get(address)))
        this.entries.set(address, { sent, invitation: null })
    }
  }

  private address(from: PublicKeyHex, room: PublicKeyHex): string {
    return hashText(`${this.host.you} ${from} ${room}`).slice(0, 32)
  }

  /** `value` as an entry and its address, when it is an invitation for this person that its sender's device signed; null for anything else. */
  private entryOf(value: unknown): [string, Entry] | null {
    // A removal of the sender's device is the reader's to hold against it, when it opens what is kept.
    const check = checkInboxInvitation(value, this.host.you, { removals: [] })
    if (!check.ok) return null
    const invitation = value as InboxInvitation
    return [this.address(check.from, check.room), { sent: sentOf(invitation.invitation.sent_at), invitation }]
  }

  private save(): void {
    const [held, answered]: [InboxInvitation[], string[]] = [[], []]
    for (const [address, { sent, invitation }] of this.entries) {
      if (invitation === null) answered.push(`${address}-${sent}`)
      else held.push(invitation)
    }
    writeJson(this.host.dir, HELD_FILE, { v: 1, of: this.host.you, held, answered })
  }

  /** The folder's `inbox-held/`, and the files it holds by the names they stand for; null with no workspace open. */
  private listed(): { folder: string; names: Set<string> } | null {
    const folder = this.host.folder()
    if (folder === null) return null
    let entries: string[] = []
    try {
      entries = readdirSync(join(folder, SETTINGS_DIR, HELD_DIR))
    } catch (error) {
      // why: no folder yet holds nothing; any other failure is noted, and the next look reads again.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.host.note('inbox-held', (error as NodeJS.ErrnoException).code ?? 'unreadable')
    }
    // A file a sync service keeps online only is listed by its placeholder, whose name is all an answer needs.
    return { folder, names: new Set(entries.map((entry) => placeholderOfEntry(entry)?.name ?? entry)) }
  }

  /** Writes or removes files in the folder; a failure leaves app data holding everything, and the next look tries again. */
  private inFolder(work: () => void): void {
    try {
      work()
    } catch (error) {
      // why: a path names a person's folder, so the code alone is noted.
      this.host.note('inbox-held', (error as NodeJS.ErrnoException).code ?? 'copy')
    }
  }

  /** The invitation a held file of the folder gives, when it is the one its name says; null for any other text. */
  private read(folder: string, name: string, address: string, sent: string): Entry | null {
    if (this.refused.has(name)) return null
    const found = readText(folder, `${HELD_DIR}/${name}`)
    // One kept online only was asked for, and is read once it is back.
    if (found.kind !== 'text') return null
    let entry: [string, Entry] | null = null
    try {
      entry = this.entryOf(JSON.parse(found.text))
    } catch {
      // why: a text that isn't JSON holds no invitation; it is refused below, as any other that isn't one.
    }
    if (entry?.[0] === address && entry[1].sent === sent) return entry[1]
    // Another person's, in a folder two people use, or a text cut short: it is left where it is.
    this.refused.add(name)
    return null
  }

  /** Of one sender's held invitations, only the latest `MOST_HELD_FROM_ONE` stay, here and in the folder. True when one went. */
  private bound(): boolean {
    const bySender = new Map<PublicKeyHex, Array<[string, string]>>()
    for (const [address, { sent, invitation }] of this.entries) {
      if (invitation === null) continue
      const { from } = invitation.invitation
      bySender.set(from, [...(bySender.get(from) ?? []), [sent, address]])
    }
    const extra = [...bySender.values()].flatMap((held) =>
      held.sort(([a, x], [b, y]) => (a + x < b + y ? -1 : 1)).slice(0, Math.max(0, held.length - MOST_HELD_FROM_ONE)),
    )
    const folder = this.host.folder()
    for (const [, address] of extra) {
      const entry = this.entries.get(address)
      this.entries.delete(address)
      if (folder === null || entry === undefined) continue
      this.inFolder(() => {
        rmSync(join(folder, SETTINGS_DIR, HELD_DIR, nameOf(address, entry)), { force: true })
      })
    }
    return extra.length > 0
  }

  /**
   * This computer's entries and the folder's files brought in step: a file that holds over an entry is taken, an
   * entry the folder lacks is written, and a file something holds over is removed. True when what is held changed.
   */
  look(): boolean {
    const listed = this.listed()
    if (listed === null) return false
    const { folder, names } = listed
    let moved = false
    for (const name of names) moved = this.meet(folder, name) || moved
    moved = this.bound() || moved
    if (moved) this.save()
    this.write(folder, names)
    return moved
  }

  /** One file of the folder: taken when it holds over this computer's entry, removed when the entry holds over it. True when it was taken. */
  private meet(folder: string, name: string): boolean {
    const [, address, sent, kind] = NAME.exec(name) ?? []
    if (address === undefined || sent === undefined) return false
    const mine = this.entries.get(address)
    if (mine !== undefined && nameOf(address, mine) === name) return false
    // The name alone tells which of the two holds, so a held file is read only when it is the later one.
    const answer: Entry = { sent, invitation: null }
    const later = kind === 'answered' ? over(answer, mine) : mine === undefined || sent > mine.sent
    if (!later) {
      this.inFolder(() => {
        rmSync(join(folder, SETTINGS_DIR, HELD_DIR, name), { force: true })
      })
      return false
    }
    const taken = kind === 'answered' ? answer : this.read(folder, name, address, sent)
    if (taken !== null) this.entries.set(address, taken)
    return taken !== null
  }

  /** Each entry the folder has no file for is written there. */
  private write(folder: string, names: ReadonlySet<string>): void {
    for (const [address, entry] of this.entries) {
      const name = nameOf(address, entry)
      if (names.has(name)) continue
      this.inFolder(() => {
        writeCopyText(folder, `${HELD_DIR}/${name}`, entry.invitation === null ? ANSWERED_TEXT : `${JSON.stringify(entry.invitation)}\n`)
      })
    }
  }

  /**
   * Keeps `invitation`, which passed its check, before it is deleted from the inbox. Throws when app data can't be
   * written, so that nothing is deleted that isn't kept.
   */
  hold(invitation: InboxInvitation): void {
    const { from, room, sent_at: sentAt } = invitation.invitation
    const [address, entry] = [this.address(from, room), { sent: sentOf(sentAt), invitation }]
    if (!over(entry, this.entries.get(address))) return
    this.entries.set(address, entry)
    this.bound()
    this.save()
    this.look()
  }

  /** The person answered the invitation from `from` for `room` signed at `sentAt`, or its node is on this computer: what is held of it goes, on each of their computers. */
  answer(from: PublicKeyHex, room: PublicKeyHex, sentAt: string): void {
    const address = this.address(from, room)
    const entry = { sent: sentOf(sentAt), invitation: null }
    const had = this.entries.get(address)
    // An invitation no block held back leaves nothing here.
    if (had === undefined || !over(entry, had)) return
    this.entries.set(address, entry)
    this.save()
    this.look()
  }

  /** Whether the invitation from `from` for `room` signed at `sentAt` was answered while it was held. */
  answered(from: PublicKeyHex, room: PublicKeyHex, sentAt: string): boolean {
    const had = this.entries.get(this.address(from, room))
    return had?.invitation === null && had.sent >= sentOf(sentAt)
  }

  /** The invitations held back that no answer was given to, whoever sent them. */
  held(): InboxInvitation[] {
    return [...this.entries.values()].flatMap(({ invitation }) => invitation ?? [])
  }
}
