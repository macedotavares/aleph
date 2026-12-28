// The people this person shares with (docs/plans/network.md, rules 22, 25):
// who a handle names, asked of their instance, and the ones met before, kept
// on this computer. A person is their key. Their handle and their name are
// what their instance last said, read again when they are looked for.

import { checkSignedProfile } from '@aleph/identity'
import { DOMAIN, HANDLE_NAME, type NetworkFailure, type NetworkPerson, type PublicKeyHex, type SignedProfile } from '@aleph/shared'
import { clientFor } from '../published/client.js'
import { readJson, writeJson } from '../identity/store.js'
import { PublicLists } from './following.js'
import type { RelayEvent } from './relay-client.js'

/** A person as `people.json` keeps them. */
interface KeptPerson {
  person: PublicKeyHex
  name: string | null
  handle: string | null
  domain: string | null
  known: boolean
  following: boolean
  blocked: boolean
  /** The rooms of the nodes of theirs this person declined: the relay names them again at each connection. */
  declined?: string[]
  /** The followed person's public nodes this person opened, each with the time of what they read. */
  seen?: Record<string, string>
}

/** The relay's word that someone named this person in a node. */
type Granted = Extract<RelayEvent, { type: 'granted' }>

const PEOPLE_FILE = 'people.json'

export type Found = { ok: true; person: NetworkPerson } | { ok: false; reason: NetworkFailure }

/** `@bob` on `home`, or `@bob@domain`: the handle and where to ask for it. Null for text that names nobody. */
function handleIn(typed: string, home: string): { handle: string; domain: string } | null {
  const [handle = '', domain = home, ...more] = typed.trim().toLowerCase().replace(/^@/, '').split('@')
  return more.length === 0 && HANDLE_NAME.test(handle) && DOMAIN.test(domain) ? { handle, domain } : null
}

const nameOn = (card: SignedProfile | null): string | null => card?.profile.name ?? null

/** The card an instance answered with, when it is `person`'s own. */
function cardOf(card: SignedProfile | undefined, person: PublicKeyHex): SignedProfile | null {
  if (card === undefined) return null
  const check = checkSignedProfile(card, { removals: [] })
  return check.ok && check.author === person ? card : null
}

export class People {
  private readonly kept = new Map<PublicKeyHex, KeptPerson>()
  /** Each person looked up by their key in this run, so a key is asked about once. */
  private readonly asked = new Set<PublicKeyHex>()
  /** The card each person's instance answered with in this run. */
  private readonly cards = new Map<PublicKeyHex, SignedProfile>()

  /** What each followed person made public, as last read. */
  readonly lists = new PublicLists()

  /** What the people blocked shared meanwhile, by room. */
  private readonly turnedAway = new Map<string, Granted>()

  constructor(
    private readonly dir: string,
    /** The instance a handle with no domain is on. */
    private readonly home: () => string = () => '',
    private readonly send: typeof fetch = fetch,
    private readonly changed: () => void = () => undefined,
  ) {
    const rows = readJson(dir, PEOPLE_FILE)
    if (Array.isArray(rows)) for (const row of rows as KeptPerson[]) this.kept.set(row.person, row)
  }

  private save(): void {
    writeJson(this.dir, PEOPLE_FILE, [...this.kept.values()])
  }

  private shown({ person, name, handle, domain, known, following, blocked }: KeptPerson): NetworkPerson {
    return { person, name, handle, domain, known, following, blocked }
  }

  /** Everyone shared with, accepted, followed or blocked, by name. */
  all(): NetworkPerson[] {
    return [...this.kept.values()]
      .filter((row) => row.known || row.following || row.blocked)
      .map((row) => this.shown(row))
      .sort((a, b) => (a.name ?? a.handle ?? '').localeCompare(b.name ?? b.handle ?? ''))
  }

  of(person: PublicKeyHex): NetworkPerson {
    const row = this.kept.get(person)
    return row === undefined ? { person, name: null, handle: null, domain: null, known: false, following: false, blocked: false } : this.shown(row)
  }

  cardFor(person: PublicKeyHex): SignedProfile | null {
    return this.cards.get(person) ?? null
  }

  /** Whether the word that someone shared a node is turned away: they are blocked, or it was declined. The relay says it once a connection, so a blocked person's is kept for `takeUp`. */
  turnsAway(word: Granted): boolean {
    const row = this.kept.get(word.owner)
    if (row?.blocked === true) this.turnedAway.set(word.room, word)
    return row?.blocked === true || row?.declined?.includes(word.room) === true
  }

  /** This person's no to a node that waited. One of someone they blocked comes back if they unblock them. */
  refuse(word: Granted, how: 'decline' | 'block'): void {
    if (how === 'block') this.turnedAway.set(word.room, word)
    else this.note(word.owner, { declined: [...(this.kept.get(word.owner)?.declined ?? []), word.room] })
  }

  /** What `person` shared while they were blocked, handed over once. */
  takeUp(person: PublicKeyHex): Granted[] {
    const words = [...this.turnedAway.values()].filter((word) => word.owner === person)
    for (const { room } of words) this.turnedAway.delete(room)
    return words
  }

  /** What is newly known of a person, kept. */
  note(person: PublicKeyHex, facts: Partial<Omit<KeptPerson, 'person'>>): void {
    const had = this.kept.get(person)
    const next = { person, name: null, handle: null, domain: null, known: false, following: false, blocked: false, ...had, ...facts }
    if (JSON.stringify(next) === JSON.stringify(had)) return
    this.kept.set(person, next)
    this.save()
    this.changed()
  }

  /** The person the exact handle `typed` names, asked of the handle's instance. */
  async find(typed: string, you: PublicKeyHex | null): Promise<Found> {
    const named = handleIn(typed, this.home())
    if (named === null) return { ok: false, reason: 'bad-handle' }
    const answer = await clientFor(named.domain, this.send).resolveHandle({ params: { name: named.handle } })
    if (!answer.ok) return { ok: false, reason: answer.code === 'not-found' || answer.code === 'released' ? 'nobody' : 'unreachable' }
    const { author, current, profile } = answer.value
    if (author === you) return { ok: false, reason: 'yourself' }
    const card = cardOf(profile, author)
    if (card !== null) this.cards.set(author, card)
    this.note(author, { handle: current, domain: named.domain, name: nameOn(card) ?? this.of(author).name })
    return { ok: true, person: this.of(author) }
  }

  /** This person's own handle on their instance, null with none claimed. */
  async own(you: PublicKeyHex): Promise<{ handle: string; domain: string } | null> {
    const domain = this.home()
    const answer = await clientFor(domain, this.send).readAuthor({ params: { author: you } })
    return answer.ok && answer.value.name !== undefined ? { handle: answer.value.name, domain } : null
  }

  /** Where to read `person`'s public nodes, and which of them this person has opened. Null for someone no instance is known for. */
  reading(person: PublicKeyHex): { client: ReturnType<typeof clientFor>; seen: Readonly<Record<string, string>> } | null {
    const row = this.kept.get(person)
    return row === undefined || row.domain === null ? null : { client: clientFor(row.domain, this.send), seen: row.seen ?? {} }
  }

  /** Asks this person's own instance for the handle and the name of `person`, once a run: someone who shared a node is named by their key alone. */
  learn(person: PublicKeyHex): void {
    if (this.asked.has(person)) return
    this.asked.add(person)
    const domain = this.home()
    void clientFor(domain, this.send)
      .readAuthor({ params: { author: person } })
      .then((answer) => {
        if (!answer.ok || answer.value.name === undefined) return
        this.note(person, { handle: answer.value.name, domain, name: nameOn(cardOf(answer.value.profile, person)) ?? this.of(person).name })
      })
      .catch(() => {
        // why: an instance that doesn't answer leaves the person as they are named so far.
      })
  }
}
