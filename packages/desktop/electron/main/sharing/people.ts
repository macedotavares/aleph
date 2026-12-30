// The people this person shares with (docs/plans/network.md, rules 22 and 25;
// docs/plans/network-1-people.md, step 1a.4): who a handle names, asked of
// their instance, and the people met before.
//
// A person is their key. Their handle and their name are what their instance
// last said of that key: a handle can pass to someone else, so it is asked
// again once a run for each person a window shows. Their instance is the one
// the handle was typed with, the one an invitation of theirs states
// (`states`), the one kept for them, or this person's own. Whatever instance
// answers, a handle counts only with the person's own signed claim of it there.
//
// Each person met is kept in app data, in the identity's own folder
// (`people.json`), since the same people are known in every workspace. A copy
// goes to the open workspace's `.aleph/people.json`, so another computer of
// this person's suggests the same people and keeps the same no. The computer
// that writes the folder's files writes the copy. Both are read as a workspace
// opens, the copy again at each read of the inbox (`look`), and of two rows for one person the one noted later holds. Both files
// name the person they belong to, and one that is someone else's is left alone:
// a computer can come to act for another person, and a folder can be shared.
//
// Nothing here is secret: keys that are public, handles and names. A person
// this one blocked is told nothing (rule 22). A no to one node is kept by the
// person's instance, which drops the invitation (`inbox-reader.ts`).

import { checkSignedHandleClaim, checkSignedProfile } from '@aleph/identity'
import { DOMAIN, HANDLE_NAME, type NetworkFailure, type NetworkPerson, type PublicKeyHex, type SignedHandleClaim, type SignedProfile } from '@aleph/shared'
import { readJson, writeJson } from '../identity/store.js'
import { clientFor } from '../published/client.js'
import { objectText, readText, writeCopyText } from '../workspace-files.js'

/** A person as the files keep them. */
interface KeptPerson {
  name: string | null
  handle: string | null
  domain: string | null
  known: boolean
  blocked: boolean
  /** When this row was last changed, in epoch ms: of two rows for one person the later holds. */
  at: number
}

const PEOPLE_FILE = 'people.json'
const KEY = /^[0-9a-f]{64}$/u
/** How long after an instance failed to answer for someone it is asked again. */
const ASK_AGAIN_MS = 60_000

const NOBODY: KeptPerson = { name: null, handle: null, domain: null, known: false, blocked: false, at: 0 }

export type Found = { ok: true; person: NetworkPerson } | { ok: false; reason: NetworkFailure }

export interface PeopleHost {
  /** The identity's folder in app data. */
  dir: string
  /** The person this computer acts for. */
  you: PublicKeyHex
  /** The instance a handle with no domain is on. */
  home: () => string
  fetch: typeof fetch
  clock: () => number
  /** The open workspace's folder, null with none open. */
  folder: () => string | null
  /** Whether this computer writes the folder's files now. */
  writesFiles: () => boolean
  /** What the windows are shown of someone changed. */
  changed: () => void
  note: (what: string, code: string) => void
}

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

/** One person's row of a file, or null for one that isn't one. A file is read as someone else's text: each field is checked. */
function rowOf(value: unknown): KeptPerson | null {
  if (typeof value !== 'object' || value === null) return null
  const row = value as Record<string, unknown>
  if (typeof row['at'] !== 'number' || !Number.isFinite(row['at'])) return null
  const [handle, domain] = [text(row['handle']), text(row['domain'])]
  const whole = handle !== null && domain !== null && HANDLE_NAME.test(handle) && DOMAIN.test(domain)
  return {
    name: text(row['name']),
    handle: whole ? handle : null,
    domain: whole ? domain : null,
    known: row['known'] === true,
    blocked: row['blocked'] === true,
    at: row['at'],
  }
}

/** The people in a file's JSON, when the file is `you`'s. */
function peopleIn(json: unknown, you: PublicKeyHex): Map<PublicKeyHex, KeptPerson> {
  const out = new Map<PublicKeyHex, KeptPerson>()
  const { of, people } = (typeof json === 'object' && json !== null ? json : {}) as { of?: unknown; people?: unknown }
  if (of !== you || typeof people !== 'object' || people === null) return out
  for (const [person, value] of Object.entries(people)) {
    const row = KEY.test(person) ? rowOf(value) : null
    if (row !== null) out.set(person, row)
  }
  return out
}

/** `@bea` on `home`, or `@bea@domain`: the handle and where to ask for it. Null for text that names nobody. */
export function handleIn(typed: string, home: string): { handle: string; domain: string } | null {
  const [handle = '', domain = home, ...more] = typed.trim().toLowerCase().replace(/^@/u, '').split('@')
  return more.length === 0 && HANDLE_NAME.test(handle) && DOMAIN.test(domain) ? { handle, domain } : null
}

/** The card an instance answered with, when `person`'s own device signed it. */
function cardOf(card: SignedProfile | undefined, person: PublicKeyHex): SignedProfile | null {
  if (card === undefined) return null
  const check = checkSignedProfile(card, { removals: [] })
  return check.ok && check.author === person ? card : null
}

export class People {
  private readonly kept: Map<PublicKeyHex, KeptPerson>
  /** What each person's instance said of them in this run. */
  private readonly said = new Map<PublicKeyHex, Pick<KeptPerson, 'name' | 'handle' | 'domain'>>()
  /** The card each person's instance answered with in this run, which goes into a node they are named in. */
  private readonly cards = new Map<PublicKeyHex, SignedProfile>()
  /** Until when nothing is asked of each person's instance: for good once it answered in this run. */
  private readonly asked = new Map<PublicKeyHex, number>()
  /** The instance an invitation of each person's states their handle is on, which nobody has checked (`states`). */
  private readonly stated = new Map<PublicKeyHex, string>()
  /** This person's own handle, as their instance answered it in this run. */
  private own: { handle: string; domain: string } | null = null
  /** The questions about people named by their keys alone, one at a time: a node of sixty members opens no sixty requests. */
  private asking: Promise<void> = Promise.resolve()

  constructor(private readonly host: PeopleHost) {
    this.kept = peopleIn(readJson(host.dir, PEOPLE_FILE), host.you)
    this.takeCopy()
  }

  /** The folder's copy read once more, for what another computer of this person's wrote there since: a block, or its end. */
  look(): void {
    if (this.takeCopy()) this.host.changed()
  }

  /** The folder's copy read into what this computer keeps: a row it holds later, or alone, holds. True when one was taken. */
  private takeCopy(): boolean {
    const folder = this.host.folder()
    if (folder === null) return false
    const found = readText(folder, PEOPLE_FILE)
    let json: unknown = null
    if (found.kind === 'text') {
      try {
        json = JSON.parse(found.text)
      } catch {
        // why: a copy that isn't JSON (a sync cut it short) holds nobody; the next change here writes it whole.
        this.host.note('people', 'unreadable-copy')
      }
    }
    let moved = false
    for (const [person, row] of peopleIn(json, this.host.you)) {
      if (row.at <= (this.kept.get(person)?.at ?? 0)) continue
      this.kept.set(person, row)
      moved = true
    }
    if (moved) this.saveHere()
    return moved
  }

  /** The people as a file holds them, a line each and in order, so a change to one reads as a change to one line. */
  private fileText(): string {
    const rows = objectText([...this.kept].map(([person, row]) => [person, JSON.stringify(row)]))
    return `{\n"v": 1,\n"of": ${JSON.stringify(this.host.you)},\n"people": ${rows.trimEnd()}\n}\n`
  }

  private saveHere(): void {
    writeJson(this.host.dir, PEOPLE_FILE, { v: 1, of: this.host.you, people: Object.fromEntries(this.kept) })
  }

  private save(): void {
    this.saveHere()
    const folder = this.host.folder()
    if (folder === null || !this.host.writesFiles()) return
    try {
      writeCopyText(folder, PEOPLE_FILE, this.fileText())
    } catch (error) {
      // why: the copy is written again with the next person met; app data holds everyone meanwhile. A path names a person, so the code alone is noted.
      this.host.note('people', (error as NodeJS.ErrnoException).code ?? 'copy')
    }
  }

  /** `person` as the windows show them: someone never met has no name and no handle. */
  of(person: PublicKeyHex): NetworkPerson {
    const { name, handle, domain, known, blocked } = { ...(this.kept.get(person) ?? NOBODY), ...this.said.get(person) }
    return { person, name, handle, domain, known, blocked }
  }

  /** Everyone known or blocked, by name: whom a window suggests, and whom Network can unblock. */
  all(): NetworkPerson[] {
    return [...this.kept.keys()]
      .map((person) => this.of(person))
      .filter((person) => person.known || person.blocked)
      .sort((a, b) => (a.name ?? a.handle ?? '').localeCompare(b.name ?? b.handle ?? '') || (a.person < b.person ? -1 : 1))
  }

  cardFor(person: PublicKeyHex): SignedProfile | null {
    return this.cards.get(person) ?? null
  }

  /**
   * A card `person` wrote in a node this person stops sharing, kept for this run where their instance gave none:
   * shared with them again, as an undo of the stop does, the node names them at once.
   */
  keepCard(person: PublicKeyHex, profile: SignedProfile): void {
    const card = cardOf(profile, person)
    if (card !== null && !this.cards.has(person)) this.cards.set(person, card)
  }

  /** What is newly known of `person`, kept with what they are called. Nothing is written for what was known already. */
  note(person: PublicKeyHex, facts: Partial<Omit<KeptPerson, 'at'>>): void {
    this.put(person, { ...(this.kept.get(person) ?? NOBODY), ...this.said.get(person), ...facts })
  }

  /**
   * An invitation from `person` states that they go by a handle on `domain`. Nobody has checked it: the next `learn`
   * asks that instance, and the handle shows only once the person's own claim of it there is read.
   */
  states(person: PublicKeyHex, domain: string): void {
    if (!DOMAIN.test(domain) || this.stated.get(person) === domain) return
    this.stated.set(person, domain)
    if (this.of(person).domain !== domain) this.asked.delete(person)
  }

  /** The instance `person` is asked about at: the one an invitation of theirs states, the one that answered or was kept for them, or this person's own. */
  private instanceOf(person: PublicKeyHex): string {
    return this.stated.get(person) ?? this.of(person).domain ?? this.host.home()
  }

  /**
   * This person's own handle and the instance it is on, as that instance answers it, for the invitations they leave;
   * null while they hold none there, or while the instance doesn't answer. Asked once a run.
   */
  async self(): Promise<{ handle: string; domain: string } | null> {
    if (this.own !== null) return this.own
    const domain = this.host.home()
    const answer = await this.read(domain, this.host.you)
    if (answer?.ok !== true) return null
    const { name, claim } = answer.value
    if (name === undefined || !this.holdsClaim(claim, this.host.you, name, domain)) return null
    this.own = { handle: name, domain }
    return this.own
  }

  private put(person: PublicKeyHex, next: KeptPerson): void {
    const had = this.kept.get(person)
    if (had !== undefined && JSON.stringify({ ...next, at: had.at }) === JSON.stringify(had)) return
    // Later than the row it replaces, even one a computer whose clock runs ahead wrote.
    this.kept.set(person, { ...next, at: Math.max(this.host.clock(), (had?.at ?? 0) + 1) })
    this.save()
    this.host.changed()
  }

  /**
   * The person the exact handle `typed` names, asked of the instance the handle is on (rule 25): this person's own for
   * `@bea`, and the one named for `@bea@other.example`, where an invitation reaches them through their inbox.
   */
  async find(typed: string): Promise<Found> {
    const named = handleIn(typed, this.host.home())
    if (named === null) return { ok: false, reason: 'bad-handle' }
    const { handle, domain } = named
    const answer = await clientFor(domain, this.host.fetch).resolveHandle({ params: { name: handle } })
    if (!answer.ok) return { ok: false, reason: answer.code === 'not-found' || answer.code === 'released' ? 'nobody' : 'instance-away' }
    const { author, current, profile, claim } = answer.value
    if (!this.holdsClaim(claim, author, handle, domain)) return { ok: false, reason: 'nobody' }
    if (author === this.host.you) return { ok: false, reason: 'yourself' }
    // A former name still finds its person, who is shown by the name they go by now, once their own claim of it is read.
    if (current !== handle) {
      this.asked.delete(author)
      this.stated.set(author, domain)
      await this.ask(author)
      if (this.of(author).handle === null) return { ok: false, reason: 'instance-away' }
    } else this.learnt(author, current, domain, profile)
    return { ok: true, person: this.of(author) }
  }

  /** Whether `claim` is `author`'s own signed word that `name` is their handle on `domain`: an instance can't name a key that never asked for it. */
  private holdsClaim(claim: SignedHandleClaim | undefined, author: PublicKeyHex, name: string, domain: string): boolean {
    if (claim === undefined) return false
    const check = checkSignedHandleClaim(claim, { removals: [] })
    return check.ok && check.author === author && claim.claim.name === name && claim.claim.domain === domain
  }

  /** What the instance at `domain` just said of `person`: shown from now on, and kept for someone met before. */
  private learnt(person: PublicKeyHex, handle: string | null, domain: string, profile: SignedProfile | undefined): void {
    const card = cardOf(profile, person)
    if (card !== null) this.cards.set(person, card)
    this.asked.set(person, Infinity)
    const before = JSON.stringify(this.of(person))
    this.said.set(person, { handle, domain: handle === null ? null : domain, name: card?.profile.name ?? this.of(person).name })
    if (JSON.stringify(this.of(person)) === before) return
    if (this.kept.has(person)) this.note(person, this.said.get(person) ?? {})
    else this.host.changed()
  }

  /**
   * Asks `person`'s instance what they are called there, once a run: someone in a node, or who shared one, is named
   * by their key alone. An instance that is away is asked again no sooner than a minute later.
   */
  learn(person: PublicKeyHex): void {
    if (person === this.host.you || (this.asked.get(person) ?? 0) > this.host.clock()) return
    this.asked.set(person, this.host.clock() + ASK_AGAIN_MS)
    this.asking = this.asking.then(() => this.ask(person))
  }

  /** What the instance at `domain` holds of `person`, or null when it doesn't answer. */
  private read(domain: string, person: PublicKeyHex) {
    return clientFor(domain, this.host.fetch)
      .readAuthor({ params: { author: person } })
      .catch((): null => {
        // why: an instance that doesn't answer leaves the person named as they are, and they are asked about again later.
        return null
      })
  }

  private async ask(person: PublicKeyHex): Promise<void> {
    const domain = this.instanceOf(person)
    const answer = await this.read(domain, person)
    if (answer === null || (!answer.ok && answer.code !== 'not-found')) return
    // An instance that knows nobody by that key holds no handle of theirs, whatever it held before.
    const { name, claim, profile } = answer.ok ? answer.value : {}
    const held = name !== undefined && this.holdsClaim(claim, person, name, domain)
    this.learnt(person, held ? name : null, domain, profile)
  }

  /** Every question about a person asked so far has its answer: for a test. */
  answered(): Promise<void> {
    return this.asking
  }
}
