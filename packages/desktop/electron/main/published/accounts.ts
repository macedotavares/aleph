// The handles the person holds, as the instances last answered
// (docs/plans/n4-publish.md, 4.3 and D9): the instance is the record of a
// handle, so they are kept in memory alone, and asked for again at each run.
// A domain joins `instances.json` once a handle is held there (4.7).

import type { InstanceLook, PublicKeyHex, PublishAccount, PublishingResult } from '@aleph/shared'
import { addDomain, claim, infoOf, look, readDomains } from './account.js'
import { clientFor, type PublishClient } from './client.js'
import type { DeviceKeyHolder } from './device-key.js'

export class Accounts {
  private readonly held = new Map<string, PublishAccount>()

  constructor(
    /** The identity's folder in app data, which holds `instances.json`. */
    private readonly dir: string,
    private readonly send: typeof fetch,
  ) {}

  clientFor(domain: string): PublishClient {
    return clientFor(domain, this.send)
  }

  domains(): string[] {
    return readDomains(this.dir)
  }

  /** The account on `domain` as last answered, when it is `person`'s. */
  on(domain: string, person: PublicKeyHex): PublishAccount | null {
    const account = this.held.get(domain)
    return account?.author === person ? account : null
  }

  all(person: PublicKeyHex): PublishAccount[] {
    return [...this.held.values()].filter((account) => account.author === person)
  }

  /** Asks `domain` what it is and which handle `person` holds there, and keeps the answer. */
  async look(domain: string, person: PublicKeyHex): Promise<PublishingResult<InstanceLook>> {
    const seen = await look(this.clientFor(domain), person)
    if (!seen.ok) return seen
    const { held: handle, registration } = seen.value
    if (handle === null) this.held.delete(domain)
    else this.keep({ domain, handle, author: person, registration })
    return seen
  }

  /** The account on `domain`, asked of the instance when none is kept. `no-account` when it holds no handle of `person`'s. */
  async ensure(domain: string, person: PublicKeyHex): Promise<PublishingResult<PublishAccount>> {
    const kept = this.on(domain, person)
    if (kept !== null) return { ok: true, value: kept }
    const seen = await this.look(domain, person)
    if (!seen.ok) return seen
    const account = this.on(domain, person)
    return account === null ? { ok: false, reason: 'no-account', domain } : { ok: true, value: account }
  }

  /** Claims `handle` on `domain` for `person`, as of `at` (Unix milliseconds). */
  async claim(domain: string, handle: string, by: { identity: DeviceKeyHolder; person: PublicKeyHex; at: number }): Promise<PublishingResult<PublishAccount>> {
    const client = this.clientFor(domain)
    const info = await infoOf(client)
    if (!info.ok) return info
    const claimed = await claim(client, by.identity, handle, by.at)
    if (!claimed.ok) return claimed
    const account = { domain, handle, author: by.person, registration: info.value.registration }
    this.keep(account)
    return { ok: true, value: account }
  }

  /** Forgets the account on `domain`: the instance no longer knows the person. */
  forget(domain: string): void {
    this.held.delete(domain)
  }

  private keep(account: PublishAccount): void {
    this.held.set(account.domain, account)
    addDomain(this.dir, account.domain)
  }
}
