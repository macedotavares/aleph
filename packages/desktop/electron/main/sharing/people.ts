// The people this person shares with (docs/plans/network.md, rules 22 and 25;
// docs/plans/network-1-people.md, step 1a.4): who a handle names, asked of
// their instance, and the people met before.
//
// A person is their key. Their handle and their name are what their instance
// last said of that key: a handle can pass to someone else, so it is asked
// again once a run for each person a window shows.
//
// Each person met is kept in app data, in the identity's own folder
// (`people.json`), since the same people are known in every workspace. A copy
// goes to the open workspace's `.aleph/people.json`, so another computer of
// this person's suggests the same people and keeps the same no. The computer
// that writes the folder's files writes the copy. Both are read as a workspace
// opens, and of two rows for one person the one noted later holds. Both files
// name the person they belong to, and one that is someone else's is left alone:
// a computer can come to act for another person, and a folder can be shared.
//
// Nothing here is secret: keys that are public, handles and names. A person
// this one declined or blocked is told nothing (rule 22).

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
  /** The rooms of the nodes of theirs this person declined: the relay names each again at every welcome. */
  declined: string[]
  /** When this row was last changed, in epoch ms: of two rows for one person the later holds. */
  at: number
}

const PEOPLE_FILE = 'people.json'
const KEY = /^[0-9a-f]{64}$/u
/** How long after an instance failed to answer for someone it is asked again. */
const ASK_AGAIN_MS = 60_000

const NOBODY: KeptPerson = { name: null, handle: null, domain: null, known: false, blocked: false, declined: [], at: 0 }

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
  const declined = Array.isArray(row['declined']) ? row['declined'].filter((room): room is string => typeof room === 'string' && KEY.test(room)) : []
  return {
    name: text(row['name']),
    handle: whole ? handle : null,
    domain: whole ? domain : null,
    known: row['known'] === true,
    blocked: row['blocked'] === true,
    declined,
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
  /** The questions about people named by their keys alone, one at a time: a node of sixty members opens no sixty requests. */
  private asking: Promise<void> = Promise.resolve()

  constructor(private readonly host: PeopleHost) {
    this.kept = peopleIn(readJson(host.dir, PEOPLE_FILE), host.you)
    this.takeCopy()
  }

  /** The folder's copy read into what this computer keeps: a row it holds later, or alone, holds. */
  private takeCopy(): void {
    const folder = this.host.folder()
    if (folder === null) return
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

  /** Whether a handle on `domain` is on this person's own instance. */
  isHome(domain: string): boolean {
    return domain === this.host.home()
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

  declined(person: PublicKeyHex, room: PublicKeyHex): boolean {
    return this.kept.get(person)?.declined.includes(room) === true
  }

  /** What is newly known of `person`, kept with what they are called. Nothing is written for what was known already. */
  note(person: PublicKeyHex, facts: Partial<Omit<KeptPerson, 'at' | 'declined'>>): void {
    this.put(person, { ...(this.kept.get(person) ?? NOBODY), ...this.said.get(person), ...facts })
  }

  /** `room`, a node of `person`'s, declined, or no longer. */
  decline(person: PublicKeyHex, room: PublicKeyHex, declined: boolean): void {
    const had = this.kept.get(person) ?? NOBODY
    const rest = had.declined.filter((held) => held !== room)
    this.put(person, { ...had, declined: declined ? [...rest, room] : rest })
  }

  private put(person: PublicKeyHex, next: KeptPerson): void {
    const had = this.kept.get(person)
    if (had !== undefined && JSON.stringify({ ...next, at: had.at }) === JSON.stringify(had)) return
    // Later than the row it replaces, even one a computer whose clock runs ahead wrote.
    this.kept.set(person, { ...next, at: Math.max(this.host.clock(), (had?.at ?? 0) + 1) })
    this.save()
    this.host.changed()
  }

  /** The person the exact handle `typed` names, asked of this person's instance (rule 25). */
  async find(typed: string): Promise<Found> {
    const home = this.host.home()
    const named = handleIn(typed, home)
    if (named === null) return { ok: false, reason: 'bad-handle' }
    // What is shared by handle travels through this person's own instance until instances keep an inbox (step 1a.3).
    if (named.domain !== home) return { ok: false, reason: 'elsewhere' }
    const answer = await clientFor(home, this.host.fetch).resolveHandle({ params: { name: named.handle } })
    if (!answer.ok) return { ok: false, reason: answer.code === 'not-found' || answer.code === 'released' ? 'nobody' : 'instance-away' }
    const { author, current, profile, claim } = answer.value
    if (!this.holdsClaim(claim, author, named.handle)) return { ok: false, reason: 'nobody' }
    if (author === this.host.you) return { ok: false, reason: 'yourself' }
    // A former name still finds its person, who is shown by the name they go by now, once their own claim of it is read.
    if (current !== named.handle) {
      this.asked.delete(author)
      await this.ask(author)
      if (this.of(author).handle === null) return { ok: false, reason: 'instance-away' }
    } else this.learnt(author, current, profile)
    return { ok: true, person: this.of(author) }
  }

  /** Whether `claim` is `author`'s own signed word that `name` is their handle on this instance: an instance can't name a key that never asked for it. */
  private holdsClaim(claim: SignedHandleClaim | undefined, author: PublicKeyHex, name: string): boolean {
    if (claim === undefined) return false
    const check = checkSignedHandleClaim(claim, { removals: [] })
    return check.ok && check.author === author && claim.claim.name === name && claim.claim.domain === this.host.home()
  }

  /** What the instance just said of `person`: shown from now on, and kept for someone met before. */
  private learnt(person: PublicKeyHex, handle: string | null, profile: SignedProfile | undefined): void {
    const card = cardOf(profile, person)
    if (card !== null) this.cards.set(person, card)
    this.asked.set(person, Infinity)
    const before = JSON.stringify(this.of(person))
    this.said.set(person, { handle, domain: handle === null ? null : this.host.home(), name: card?.profile.name ?? this.of(person).name })
    if (JSON.stringify(this.of(person)) === before) return
    if (this.kept.has(person)) this.note(person, this.said.get(person) ?? {})
    else this.host.changed()
  }

  /**
   * Asks this person's instance what `person` is called there, once a run: someone in a node, or who shared one, is
   * named by their key alone. An instance that is away is asked again no sooner than a minute later.
   */
  learn(person: PublicKeyHex): void {
    if (person === this.host.you || (this.asked.get(person) ?? 0) > this.host.clock()) return
    this.asked.set(person, this.host.clock() + ASK_AGAIN_MS)
    this.asking = this.asking.then(() => this.ask(person))
  }

  private async ask(person: PublicKeyHex): Promise<void> {
    const answer = await clientFor(this.host.home(), this.host.fetch)
      .readAuthor({ params: { author: person } })
      .catch((): null => {
        // why: an instance that doesn't answer leaves the person named as they are, and they are asked about again later.
        return null
      })
    if (answer === null || (!answer.ok && answer.code !== 'not-found')) return
    // An instance that knows nobody by that key holds no handle of theirs, whatever it held before.
    const { name, claim, profile } = answer.ok ? answer.value : {}
    const held = name !== undefined && this.holdsClaim(claim, person, name)
    this.learnt(person, held ? name : null, profile)
  }

  /** Every question about a person asked so far has its answer: for a test. */
  answered(): Promise<void> {
    return this.asking
  }
}
