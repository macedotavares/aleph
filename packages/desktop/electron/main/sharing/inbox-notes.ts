// The notes a person's computers leave each other about the person's inbox
// (docs/plans/network-1-people.md, section 10). A sender wraps an invitation's
// key for the person's key and for the computers they knew of, so a computer
// approved later with the code words can't open it. Another of the person's
// computers passes it the key here, in the box the sender would have made, and
// the instance the inbox is on, which it has no other way to learn.
//
// A note is one file in the open workspace's folder,
// `.aleph/inbox-notes/<device key>.json`, which that computer alone writes,
// whether or not it writes the org files, so a folder sync has nothing to
// merge. It names an invitation by the hash of its signature and never holds a
// title, a name or a handle, sealed or not.
//
// Anyone with the folder can write a file there, so a note is taken only when a
// device this person vouches for signed it, no removal names that device, and
// the file goes by that device's key. A removed computer's file is deleted. Any
// other that isn't a note for this person is left where it is: the folder may
// be one two people use. What a passed key opens is still proved by the
// invitation's sender, and a false key opens nothing.

import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { checkInboxNote } from '@aleph/identity'
import {
  MOST_NOTE_KEYS,
  placeholderOfEntry,
  type InboxInvitation,
  type InboxNoteBody,
  type InboxNoteCheck,
  type InboxNoteKey,
  type PublicKeyHex,
  type SignerProof,
} from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { hashText } from '../org-file-state.js'
import { readText, writeCopyText } from '../workspace-files.js'
import { whereFileIs } from '../workspace-folder.js'
import { SETTINGS_DIR } from '../workspace-settings.js'

const NOTES_DIR = 'inbox-notes'
const NAME = /^([0-9a-f]{64})\.json$/u
/** The largest file read, in bytes: a note of the most keys is under 400 KB. */
const MOST_BYTES = 512 * 1024

export interface NotesHost {
  actor: Actor
  /** The open workspace's folder, null with none open. */
  folder: () => string | null
  /** The person's other computers, approved and not removed, as the service knows them now. */
  devices: () => readonly PublicKeyHex[]
  /** This person's instance, and whether they go by a handle there. */
  home: () => string
  held: () => boolean
  clock: () => number
  note: (what: string, code: string) => void
}

/** One file as a look found it. `unread`: a sync service keeps it online only, or it won't open now. */
type Met = { kind: 'text'; text: string; sha256: string } | { kind: 'missing' | 'unread' }

/** How a note names an invitation (`InboxNoteKey.of`). */
const nameOf = (invitation: InboxInvitation): string => hashText(invitation.sig)

/** Whether two notes say the same, whenever each was written. */
const saysTheSame = (a: InboxNoteBody, b: InboxNoteBody): boolean => JSON.stringify({ ...a, written_at: '' }) === JSON.stringify({ ...b, written_at: '' })

/** The signer a text's JSON names, unproved: only its removals are asked with it. Null for a value that is no object. */
function signerOf(value: unknown): SignerProof | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as { signer: SignerProof }).signer : null
}

export class InboxNotes {
  /** What this person's other computers say, by the computer that wrote it. */
  private readonly accepted = new Map<PublicKeyHex, InboxNoteBody>()
  /** The hash each other computer's file had when it was last judged, taken or not, so one text is checked once. */
  private readonly judged = new Map<PublicKeyHex, string>()
  /** What this computer's own note says, as it last wrote it or found it at a start. */
  private own: InboxNoteBody | null = null
  /** The hash of this computer's file as the folder holds it, null with none, and the hash it has while it says `own`. */
  private ownFile: string | null = null
  private ownText: string | null = null
  /** This computer's file can't be read now, so nothing is written over what it says. */
  private ownUnread = false
  /** The person's other computers at the last look. */
  private known = ''
  private passing: Promise<void> = Promise.resolve()

  constructor(private readonly host: NotesHost) {}

  // --- reading ---------------------------------------------------------------------

  /** The folder's notes read again, each text checked once. True when what another computer says changed. */
  look(): boolean {
    const folder = this.host.folder()
    const devices = folder === null ? null : this.listed(folder)
    if (folder === null || devices === null) return false
    this.judgeAgain()
    const { device: you } = this.host.actor
    this.lookAtOwn(devices.has(you) ? this.read(folder, you) : { kind: 'missing' })
    let moved = false
    for (const device of this.judged.keys()) if (!devices.has(device)) moved = this.forget(device) || moved
    for (const device of devices) if (device !== you) moved = this.meet(folder, device) || moved
    return moved
  }

  /** The person's other computers changed since the last look: one may be removed, so every note is judged anew. */
  private judgeAgain(): void {
    const known = this.host.devices().join(' ')
    if (known !== this.known) for (const device of this.judged.keys()) this.judged.set(device, '')
    this.known = known
  }

  /** The computers the folder holds a file of, by their names alone; null when it can't be listed, which leaves everything as it was. */
  private listed(folder: string): Set<PublicKeyHex> | null {
    try {
      const entries = readdirSync(join(folder, SETTINGS_DIR, NOTES_DIR))
      // A file a sync service keeps online only is listed by its placeholder, and reading it asks for it.
      return new Set(entries.flatMap((entry) => NAME.exec(placeholderOfEntry(entry)?.name ?? entry)?.[1] ?? []))
    } catch (error) {
      // why: no folder yet holds no note; any other failure is noted, and the next look lists it again. A path names a person, so the code alone is noted.
      const code = (error as NodeJS.ErrnoException).code ?? 'unreadable'
      if (code === 'ENOENT') return new Set()
      this.host.note('inbox-notes', code)
      return null
    }
  }

  /** `device`'s file as it is now. One too large for a note is taken as an empty text, which is none, and never read. */
  private read(folder: string, device: PublicKeyHex): Met {
    const place = whereFileIs(join(folder, SETTINGS_DIR, NOTES_DIR, `${device}.json`))
    if (place.kind === 'here' && place.stamp.size > MOST_BYTES) return { kind: 'text', text: '', sha256: hashText('') }
    const found = readText(folder, `${NOTES_DIR}/${device}.json`)
    if (found.kind === 'text') return { kind: 'text', text: found.text, sha256: found.sha256 }
    return { kind: found.kind === 'missing' ? 'missing' : 'unread' }
  }

  /** Whether `text` is a note `device` wrote for this person's computers. */
  private judge(text: string, device: PublicKeyHex): InboxNoteCheck {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      // why: a text that isn't JSON, which a sync may have cut short, is no note.
      return { ok: false, reason: 'malformed' }
    }
    const signer = signerOf(value)
    if (signer === null) return { ok: false, reason: 'malformed' }
    const check = checkInboxNote(value, this.host.actor.person, { removals: this.host.actor.removalsFor(signer) })
    // A true note under another computer's name would stand in the way of the one that computer writes.
    return check.ok && check.device !== device ? { ok: false, reason: 'wrong-device' } : check
  }

  private forget(device: PublicKeyHex): boolean {
    this.judged.delete(device)
    return this.accepted.delete(device)
  }

  /** Another computer's file: taken when it is that computer's note. True when what the computer says changed. */
  private meet(folder: string, device: PublicKeyHex): boolean {
    const found = this.read(folder, device)
    if (found.kind === 'missing') return this.forget(device)
    if (found.kind !== 'text' || this.judged.get(device) === found.sha256) return false
    this.judged.set(device, found.sha256)
    const check = this.judge(found.text, device)
    if (!check.ok) {
      if (check.reason === 'removed') this.drop(folder, device)
      return this.accepted.delete(device)
    }
    const had = this.accepted.get(device)
    this.accepted.set(device, check.note)
    return had === undefined || !saysTheSame(had, check.note)
  }

  /**
   * This computer's own file. It is taken at a start, which keeps the boxes it holds, and when it is no older than what
   * this computer last said. An older copy someone put there, or another text, stands until the next `pass` writes over it.
   */
  private lookAtOwn(found: Met): void {
    this.ownUnread = found.kind === 'unread'
    if (found.kind === 'unread') return
    this.ownFile = found.kind === 'text' ? found.sha256 : null
    if (found.kind !== 'text' || found.sha256 === this.ownText) return
    const check = this.judge(found.text, this.host.actor.device)
    // Times in the wire's form sort as text.
    if (!check.ok || (this.own !== null && check.note.written_at < this.own.written_at)) return
    this.own = check.note
    this.ownText = found.sha256
  }

  // --- what the notes say ------------------------------------------------------------

  /** Each box the person's other computers passed this one for `invitation`. */
  boxes(invitation: InboxInvitation): string[] {
    const [of, { device }] = [nameOf(invitation), this.host.actor]
    return [...this.accepted.values()].flatMap(({ keys }) => keys.filter((key) => key.of === of && key.to === device).map((key) => key.box))
  }

  /** The instance the person's inbox is on, as the latest note of another of their computers says; null with no note. */
  domain(): string | null {
    let latest: InboxNoteBody | null = null
    for (const note of this.accepted.values()) if (latest === null || note.written_at > latest.written_at) latest = note
    return latest?.domain ?? null
  }

  // --- writing -----------------------------------------------------------------------

  /** This computer's note brought in line with `pending`, the invitations the person may still answer and this computer opened. One at a time. */
  pass(pending: readonly InboxInvitation[]): Promise<void> {
    this.passing = this.passing
      .then(() => this.passOnce(pending))
      .catch((error: unknown) => {
        // A key store that can't sign now, most likely, or a folder that can't be written: the next pass tries again. A path names a person, so the code alone is noted.
        this.host.note('inbox-notes', (error as NodeJS.ErrnoException).code ?? (error instanceof Error ? error.name : 'failed'))
      })
    return this.passing
  }

  private async passOnce(pending: readonly InboxInvitation[]): Promise<void> {
    const { actor, devices, home, held, clock } = this.host
    const folder = this.host.folder()
    if (folder === null || this.ownUnread || !held()) return
    const others = [...devices()]
    if (others.length === 0) {
      if (this.ownFile !== null) this.drop(folder, actor.device)
      return
    }
    const said = { domain: home(), keys: await this.keysFor(pending, others), yes: [] }
    const stands = this.own !== null && this.ownFile !== null && this.ownFile === this.ownText
    if (stands && this.own !== null && saysTheSame(this.own, { ...this.own, ...said })) return
    const signed = await actor.inboxNote({ ...said, at: clock() })
    const text = `${JSON.stringify(signed)}\n`
    writeCopyText(folder, `${NOTES_DIR}/${actor.device}.json`, text)
    this.own = signed.note
    this.ownFile = this.ownText = hashText(text)
  }

  /** The key of each of `pending` for each of `others` its sender made no wrap for, the latest invitations first: the box the note holds already, or one made now. */
  private async keysFor(pending: readonly InboxInvitation[], others: readonly PublicKeyHex[]): Promise<InboxNoteKey[]> {
    const had = new Map(this.own?.keys.map((key) => [`${key.of} ${key.to}`, key]))
    const keys: InboxNoteKey[] = []
    const latestFirst = [...pending].sort((a, b) => (`${a.invitation.sent_at} ${a.sig}` < `${b.invitation.sent_at} ${b.sig}` ? 1 : -1))
    for (const invitation of latestFirst) {
      if (keys.length >= MOST_NOTE_KEYS) break
      const of = nameOf(invitation)
      const wrapped = new Set(invitation.invitation.wraps.map((wrap) => wrap.to))
      const without = others.filter((other) => !wrapped.has(other))
      const fresh = without.filter((other) => !had.has(`${of} ${other}`))
      const made = fresh.length === 0 ? [] : await this.host.actor.passKeys(invitation, fresh, this.boxes(invitation))
      const boxes = new Map(made.map((wrap) => [wrap.to, { of, ...wrap }]))
      // In the order of the computers, so a note that says the same reads the same.
      keys.push(...without.flatMap((other) => had.get(`${of} ${other}`) ?? boxes.get(other) ?? []))
    }
    return keys.slice(0, MOST_NOTE_KEYS)
  }

  /** `device`'s file removed: a removed computer's, or this one's own once the person has no other. */
  private drop(folder: string, device: PublicKeyHex): void {
    try {
      rmSync(join(folder, SETTINGS_DIR, NOTES_DIR, `${device}.json`), { force: true })
      if (device !== this.host.actor.device) return
      this.own = this.ownFile = this.ownText = null
    } catch (error) {
      // why: the file stays with nothing taken from it. A path names a person, so the code alone is noted.
      this.host.note('inbox-notes', (error as NodeJS.ErrnoException).code ?? 'failed')
    }
  }
}
