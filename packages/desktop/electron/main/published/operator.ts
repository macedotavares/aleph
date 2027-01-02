// The instances this person looks after (docs/plans/operator.md): claiming one with the code
// its server printed, and the orders that change its rules. Each is signed by this computer's
// device key and sent once. Which instances they are is kept in `instances.json`, so that
// Settings has its page at once. What they hold is the instance's to say, at each order.

import { randomBytes } from 'node:crypto'
import { signOperatorClaim, signOperatorOrder } from '@aleph/identity'
import type { OperatorAnswer, OperatorOrder, PublicKeyHex, PublishingResult } from '@aleph/shared'
import { addDomain, infoOf, readOperated, setOperated } from './account.js'
import type { PublishClient } from './client.js'
import { withKey, type DeviceKeyHolder } from './device-key.js'

/** Chosen at random for each request, so that two signed in one second are two documents. */
const nonce = (): string => randomBytes(32).toString('hex')

interface Parts {
  /** The identity's folder in app data, which holds `instances.json`. */
  dir: string
  identity: DeviceKeyHolder
  clientFor: (domain: string) => PublishClient
  /** The app's clock, in Unix milliseconds. */
  clock: () => number
  /** Called when the instances the person runs changed. */
  changed: () => void
}

export class Operated {
  constructor(private readonly o: Parts) {}

  /** The instances `person` runs, as far as this computer knows. */
  of(person: PublicKeyHex): string[] {
    return readOperated(this.o.dir, person)
  }

  /** Makes `person` the operator of the instance of `domain`, with the code its server printed. */
  async claim(domain: string, code: string, person: PublicKeyHex): Promise<PublishingResult<OperatorAnswer>> {
    const client = this.o.clientFor(domain)
    const info = await infoOf(client)
    if (!info.ok) return info
    const signed = await withKey(this.o.identity, (seed, signer) =>
      signOperatorClaim({ domain, person, code, askedAt: this.o.clock(), nonce: nonce() }, seed, signer),
    )
    if (!signed.ok) return { ...signed, domain }
    const answer = await client.claimInstance({ body: signed.value })
    if (!answer.ok) return { ok: false, reason: answer.code, domain }
    addDomain(this.o.dir, domain)
    this.note(domain, person, true)
    return answer
  }

  /** Sends one order, and answers the rules and lists as they then stand. An instance that has another operator now leaves the list. */
  async order(domain: string, order: OperatorOrder, person: PublicKeyHex): Promise<PublishingResult<OperatorAnswer>> {
    const signed = await withKey(this.o.identity, (seed, signer) =>
      signOperatorOrder({ domain, person, order, askedAt: this.o.clock(), nonce: nonce() }, seed, signer),
    )
    if (!signed.ok) return { ...signed, domain }
    const answer = await this.o.clientFor(domain).orderInstance({ body: signed.value })
    if (answer.ok) this.note(domain, person, true)
    else if (answer.code === 'not-operator') this.note(domain, person, false)
    return answer.ok ? answer : { ok: false, reason: answer.code, domain }
  }

  /** Asks each of `domains` whether `person` runs it, which another of their computers may have claimed. One that doesn't answer stays as it was. */
  async learn(domains: readonly string[], person: PublicKeyHex): Promise<void> {
    for (const domain of domains) await this.order(domain, { do: 'read' }, person)
  }

  private note(domain: string, person: PublicKeyHex, runs: boolean): void {
    if (this.of(person).includes(domain) === runs) return
    setOperated(this.o.dir, domain, runs ? person : null)
    this.o.changed()
  }
}
