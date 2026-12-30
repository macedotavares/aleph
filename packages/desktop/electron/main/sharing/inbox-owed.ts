// The deletes this person's Aleph owes to inboxes (docs/formats/instance-api.md,
// The two requests): an invitation in their own inbox that they answered, and
// one they left in someone else's and take back. Both are the same signed
// request, and the instance tells the two apart by who signed it.
//
// The person's own delete drops an invitation they accepted or declined, so
// the answer holds on each of their computers. The sender's delete takes back
// an invitation whose person accepted, was taken out of the node, or whose
// node is no longer shared: it also frees the place the invitation held in the
// sender's count there (What a delete leaves).
//
// An instance may be away when a delete is owed, and the node it was for may
// be gone from this computer by then. So each is kept in the identity's own
// folder in app data (`inbox-owed.json`), beside the people met, until its
// instance answers. The file names the person it belongs to and holds keys
// that are public, domains and times.

import { DOMAIN, type PublicKeyHex } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { readJson, writeJson } from '../identity/store.js'
import { clientFor } from '../published/client.js'

/** One invitation to delete: whose inbox it is in and on which instance, who left it, for which room, and when it was signed. */
export interface OwedDelete {
  domain: string
  person: PublicKeyHex
  from: PublicKeyHex
  room: PublicKeyHex
  sent_at: string
}

const OWED_FILE = 'inbox-owed.json'
const KEY = /^[0-9a-f]{64}$/u

/** The instance's answers that leave a delete owed: no answer, a fault of its own, and a clock the two don't share yet. */
const TRY_AGAIN = new Set(['unreachable', 'bad-answer', 'internal', 'expired', 'ahead-of-clock', 'replayed'])

export interface OwedHost {
  /** The identity's folder in app data. */
  dir: string
  actor: Actor
  fetch: typeof fetch
  clock: () => number
  note: (what: string, code: string) => void
}

const same = (a: OwedDelete, b: OwedDelete): boolean =>
  a.domain === b.domain && a.person === b.person && a.from === b.from && a.room === b.room && a.sent_at === b.sent_at

/** One row of the file, or null for what isn't one. */
function owedOf(value: unknown): OwedDelete | null {
  if (typeof value !== 'object' || value === null) return null
  const { domain, person, from, room, sent_at: sentAt } = value as Record<string, unknown>
  const keys = [person, from, room].every((key) => typeof key === 'string' && KEY.test(key))
  if (!keys || typeof domain !== 'string' || !DOMAIN.test(domain) || typeof sentAt !== 'string') return null
  return { domain, person: person as PublicKeyHex, from: from as PublicKeyHex, room: room as PublicKeyHex, sent_at: sentAt }
}

/** The deletes a file holds, when the file is `you`'s. */
function owedIn(json: unknown, you: PublicKeyHex): OwedDelete[] {
  const { of, deletes } = (typeof json === 'object' && json !== null ? json : {}) as { of?: unknown; deletes?: unknown }
  if (of !== you || !Array.isArray(deletes)) return []
  return deletes.flatMap((value) => owedOf(value) ?? [])
}

export class InboxDeletes {
  private kept: OwedDelete[]
  /** The pass that sends what is kept, one at a time. */
  private sending: Promise<void> = Promise.resolve()

  constructor(private readonly host: OwedHost) {
    this.kept = owedIn(readJson(host.dir, OWED_FILE), host.actor.person)
  }

  private save(): void {
    writeJson(this.host.dir, OWED_FILE, { v: 1, of: this.host.actor.person, deletes: this.kept })
  }

  /** Keeps a delete and sends it. One kept already is kept once. */
  add(owed: OwedDelete): void {
    if (!this.kept.some((held) => same(held, owed))) {
      this.kept.push(owed)
      this.save()
    }
    void this.send()
  }

  /** Whether the delete of that invitation still waits for its instance. */
  owes(owed: OwedDelete): boolean {
    return this.kept.some((held) => same(held, owed))
  }

  /** Whether a delete of any invitation from `from` for `room` in `person`'s inbox still waits. */
  owesAt(person: PublicKeyHex, from: PublicKeyHex, room: PublicKeyHex): boolean {
    return this.kept.some((held) => held.person === person && held.from === from && held.room === room)
  }

  /** Sends each delete that waits, and takes out the ones their instance answered. Passes run one after another. */
  send(): Promise<void> {
    const pass = this.sending.then(async () => {
      for (const owed of [...this.kept]) await this.sendOne(owed)
    })
    this.sending = pass.catch((error: unknown) => {
      this.host.note('inbox-delete', error instanceof Error ? error.name : 'failed')
    })
    return this.sending
  }

  private async sendOne(owed: OwedDelete): Promise<void> {
    const { domain, person, from, room, sent_at: sentAt } = owed
    const { actor, fetch, clock } = this.host
    const body = await actor.inboxDelete({ domain, person, from, room, sentAt, at: clock() })
    const answer = await clientFor(domain, fetch).deleteInvitation({ params: { person, from, room }, body })
    if (!answer.ok && TRY_AGAIN.has(answer.code)) return
    // Deleted, gone already, or refused for a reason the same request would meet again: an inbox its person gave up, an instance with none.
    if (!answer.ok && answer.code !== 'not-registered' && answer.code !== 'not-found') this.host.note('inbox-delete', answer.code)
    this.kept = this.kept.filter((held) => !same(held, owed))
    this.save()
  }
}
