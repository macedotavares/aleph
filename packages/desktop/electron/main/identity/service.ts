// The identity service (docs/plans/n1-identity.md, sections 4.4 and 4.5): one
// method per channel, the view the Identity page shows, and the tick that
// follows the open workspace's folder. It belongs to the app, and asks for the
// workspace's folder at each call (D18), so it follows whichever is open.
//
// Its calls run one at a time, in the order they came, so a tick never reads
// files a set-up is halfway through writing. A wrong word or passphrase is an
// answer with a reason, never a thrown error (D23). What it keeps in memory is
// never a seed or a word: the places of a sheet check, the tries left of each
// request, and the code key of this computer's own request while it waits.
//
// The parts: `own-key.ts` (set-up, the sheet, recovery), `asking.ts` (a new
// computer's request), `holding.ts` (approving and removing), `tick.ts` (the
// folder), `view.ts` (the page), with `context.ts` holding what they share
// and `folder-carrier.ts` the folder's files. `removals.ts` gives the
// removals a check of a signature takes.
//
// Publishing adds four (docs/plans/n4-publish.md, section 4.8): the device
// key handed to a callback and wiped after it (`withDeviceKey`, in
// `context.ts`), the display name's card (`profile.ts`), the removals this
// computer knows, and the removals an instance holds, learned as the folder's
// are. A new card is told to a listener (`onCard`), so publishing carries it to
// the instances at once.

import { createHash } from 'node:crypto'
import type { DeviceRemoval, IdentityResult, IdentityView, PublicKeyHex, SignerProof } from '@aleph/shared'
import { actorOf, type Actor } from './actor.js'
import { ask, cancelAsk } from './asking.js'
import { dropPending, refuse, withDeviceKey, type Context, type IdentityOptions } from './context.js'
import { closeScans } from './folder-scan.js'
import { approve, remove } from './holding.js'
import { challenge, confirmSheet, create, forgetKey, recover, rejoin, sheet } from './own-key.js'
import { setName } from './profile.js'
import { knownRemovals, learnRemovals, removalsFor } from './removals.js'
import { tick } from './tick.js'
import { viewOf } from './view.js'

const STOPPED: IdentityView = { available: false }

/** A view's fingerprint, so a change is told without keeping the view, which can hold a request's words. */
const fingerprint = (view: IdentityView): string => createHash('sha256').update(JSON.stringify(view)).digest('hex')

export class IdentityService {
  readonly #ctx: Context
  #queue: Promise<unknown> = Promise.resolve()
  #seen: string | null = null
  #stopped = false
  readonly #cardListeners = new Set<() => void>()

  constructor(options: IdentityOptions) {
    this.#ctx = { ...options, memory: { challenge: null, tries: new Map(), pending: null, ranOut: null, deviceOpens: null } }
  }

  /** Runs `job` after every call before it. Once stopped, a call answers `stopped` and does nothing. */
  #run<T>(job: () => Promise<T> | T, stopped: T): Promise<T> {
    const next = this.#queue.then(() => (this.#stopped ? stopped : job()))
    this.#queue = next.catch(() => {
      // why: the caller of this call gets its failure; the queue only waits for it to end.
    })
    return next
  }

  #refused<T>(job: () => Promise<IdentityResult<T>> | IdentityResult<T>): Promise<IdentityResult<T>> {
    return this.#run(job, refuse('unavailable'))
  }

  /** What the page shows now, without looking at the folder first. */
  view(): Promise<IdentityView> {
    return this.#run(() => viewOf(this.#ctx), STOPPED)
  }

  /** One tick, then whether the view differs from the one last seen (`identity:changed`). */
  tick(): Promise<boolean> {
    return this.#run(async () => {
      await tick(this.#ctx)
      const seen = fingerprint(await viewOf(this.#ctx))
      const changed = seen !== this.#seen
      this.#seen = seen
      return changed
    }, false)
  }

  /**
   * `identity:state`: a tick, then the view. A key store that refused once is
   * tried again here, each time the page asks, and never by the timer's tick. `moved` is called when the view differs
   * from the one last seen: the next tick finds no difference then, so this is the one call that can say it.
   */
  state(moved: () => void = () => undefined): Promise<IdentityView> {
    return this.#run(async () => {
      if (this.#ctx.memory.deviceOpens === false) this.#ctx.memory.deviceOpens = null
      await tick(this.#ctx)
      const view = await viewOf(this.#ctx)
      const seen = fingerprint(view)
      if (seen !== this.#seen) moved()
      this.#seen = seen
      return view
    }, STOPPED)
  }

  /** `identity:unlock`: opens a passphrase store for this run. A system store needs nothing. */
  unlock(passphrase: string): Promise<IdentityResult> {
    return this.#refused(async () => {
      const { store, memory } = this.#ctx
      if (store.kind === 'system') return { ok: true }
      const unlocked = await store.unlock(passphrase)
      if (!unlocked.ok) return refuse(unlocked.reason === 'unreadable' ? 'key-store' : unlocked.reason)
      memory.deviceOpens = null
      return { ok: true }
    })
  }

  /** `identity:create`. */
  create(passphrase: string | null): Promise<IdentityResult<{ words: string[] }>> {
    return this.#refused(() => create(this.#ctx, passphrase))
  }

  /** `identity:sheet`. */
  sheet(): Promise<IdentityResult<{ words: string[] }>> {
    return this.#refused(() => sheet(this.#ctx))
  }

  /** `identity:challenge`. */
  challenge(): Promise<IdentityResult<{ ask: number[] }>> {
    return this.#refused(() => challenge(this.#ctx))
  }

  /** `identity:confirm-sheet`. */
  confirmSheet(answers: readonly string[]): Promise<IdentityResult> {
    return this.#refused(() => confirmSheet(this.#ctx, answers))
  }

  /** `identity:recover`. */
  recover(text: string, passphrase: string | null, other: boolean): Promise<IdentityResult> {
    return this.#refused(() => recover(this.#ctx, text, passphrase, other))
  }

  /** `identity:ask`. */
  ask(): Promise<IdentityResult> {
    return this.#refused(() => ask(this.#ctx))
  }

  /** `identity:cancel-ask`. */
  cancelAsk(): Promise<IdentityResult> {
    return this.#refused(() => cancelAsk(this.#ctx))
  }

  /** `identity:approve`: the five words the new computer shows. Answers the name its request carries. */
  approve(words: readonly string[]): Promise<IdentityResult<{ name: string }>> {
    return this.#refused(() => approve(this.#ctx, words))
  }

  /** `identity:remove`. */
  remove(device: PublicKeyHex): Promise<IdentityResult> {
    return this.#refused(() => remove(this.#ctx, device))
  }

  /** `identity:rejoin`: a removed computer that holds the key vouches for a new device key of its own. */
  rejoin(): Promise<IdentityResult> {
    return this.#refused(() => rejoin(this.#ctx))
  }

  /** `identity:forget-key`: a removed computer that holds the key deletes its copy of it. */
  forgetKey(): Promise<IdentityResult> {
    return this.#refused(() => forgetKey(this.#ctx))
  }

  /**
   * The removals a check of `signer`'s signature takes: the ones this computer
   * knows, and the signer's own removal in the open workspace's folder, looked
   * up by its path now (docs/plans/n1-review2-fixes.md, DF9).
   */
  removalsFor(signer: SignerProof): Promise<DeviceRemoval[]> {
    return this.#run(() => removalsFor(this.#ctx, signer), [])
  }

  /**
   * Runs `use` with this computer's device seed and the proof that goes
   * beside what it signs, and wipes the seed once `use` settles or throws
   * (`withDeviceKey` in `context.ts`, with its refusals). It runs in the
   * service's line, so no tick reads the files while it holds the key, and
   * `use` must not wait on another call of this service, which would wait
   * for it in turn. A throw of `use` reaches the caller.
   */
  withDeviceKey<T>(use: (seed: Uint8Array, signer: SignerProof) => T | Promise<T>): Promise<IdentityResult<{ value: T }>> {
    return this.#refused(() => withDeviceKey(this.#ctx, use))
  }

  /** `identity:set-name`: a new display name's card, or one with no name for null. */
  async setName(name: string | null): Promise<IdentityResult> {
    const result = await this.#refused(() => setName(this.#ctx, name))
    if (result.ok) for (const listener of this.#cardListeners) listener()
    return result
  }

  /** Hears each new card `setName` writes, after it is written. Answers the way to stop hearing. */
  onCard(listener: () => void): () => void {
    this.#cardListeners.add(listener)
    return () => {
      this.#cardListeners.delete(listener)
    }
  }

  /** The removals this computer knows, each the person's and verified: none with no identity here. */
  knownRemovals(): Promise<DeviceRemoval[]> {
    return this.#run(() => knownRemovals(this.#ctx), [])
  }

  /** Merges the removals an instance holds that verify as the person's into `known.json`. Answers how many were new. */
  learnRemovals(removals: readonly DeviceRemoval[]): Promise<number> {
    return this.#run(() => learnRemovals(this.#ctx, removals), 0)
  }

  /**
   * This computer as it acts for its person in a shared node
   * (docs/plans/shared-node.md, D31): signing, sealing and opening as
   * functions, so no seed leaves this folder. Null when it can't act: no
   * identity here, a removed computer, or a key store still locked.
   */
  actor(): Promise<Actor | null> {
    return this.#run(() => actorOf(this.#ctx), null)
  }

  /** Stops the service: every later call answers as if identity were off, and what memory holds is dropped. */
  stop(): void {
    this.#stopped = true
    this.#cardListeners.clear()
    const { memory } = this.#ctx
    dropPending(memory)
    memory.ranOut = null
    memory.challenge = null
    memory.tries.clear()
    closeScans()
  }
}
