// The publishing service (docs/plans/n4-publish.md, step 10): one method per
// channel of section 4.11, and the view the window shows. It belongs to the
// app, and asks for the open workspace at each call, so it follows whichever
// is open (`workspace.ts`). The work is the other files' of this folder.
//
// The calls that reach an instance run one at a time, in the order they came,
// as the identity service's do, and the keeper's reconcile takes its turn
// among them. A second publish, unpublish or signing again while one runs
// answers `busy`. The view, the list and a cancel wait for nothing, since the
// window reads them while a publish runs. A refusal is an answer with a
// reason, never a thrown error.

import {
  addressOf,
  type ChangeSet,
  type InstanceLook,
  type OperatorAnswer,
  type OperatorOrder,
  type PublicKeyHex,
  type PublishAccount,
  type PublishedBlock,
  type PublishedList,
  type PublishedView,
  type PublishFailure,
  type PublishingResult,
  type PublishPlan,
  type PublishProgress,
  type ResignChoice,
  type ResignOutcome,
  type ResignPlan,
  type UnpublishPlan,
} from '@aleph/shared'
import { readLocal } from '../identity/context.js'
import { readCard } from '../identity/profile.js'
import type { IdentityService } from '../identity/service.js'
import { AppError, type Ctx } from '../services/context.js'
import { markOf, setPublished } from '../services/published-mark.js'
import { inLine } from '../services/write-line.js'
import { Accounts } from './accounts.js'
import { defaultInstance, domainOf } from './config.js'
import { publishPlan, unpublishPlan } from './dialog.js'
import { publishedList } from './list.js'
import { Operated } from './operator.js'
import { readNode } from './plan.js'
import { resign, resignPlan, type Resigner } from './resign.js'
import { send, unpublish, type Call, type Sender } from './send.js'
import { holdsPublished, readRoot, readRoots, takedownOf } from './store.js'
import { folderOf, PublishedWorkspace } from './workspace.js'

/** The least time between two tellings of the view while a call reports its progress. */
const PROGRESS_EVERY_MS = 250

/** What the service is made with. */
export interface PublishedOptions {
  /** The app data's `identity/` folder. */
  dir: string
  /** The open workspace, or null with none open. */
  getCtx: () => Ctx | null
  identity: Pick<IdentityService, 'withDeviceKey' | 'view' | 'knownRemovals' | 'learnRemovals' | 'remove' | 'setName' | 'onCard'>
  fetch: typeof fetch
  env: Readonly<Record<string, string | undefined>>
  /** The app's clock, in Unix milliseconds. */
  clock: () => number
  /** `onChangeSet` and `asWindow` of `ipc/graph-changed.ts`, passed in, since this folder imports nothing from `ipc`. */
  onChangeSet: (listener: (set: ChangeSet | null) => void) => () => void
  asWindow: <T>(webContentsId: number, write: () => T) => T
}

/** A call's ground: the open workspace and the person publishing from it. */
interface Ground {
  at: PublishedWorkspace
  person: PublicKeyHex
}

const OK: PublishingResult = { ok: true, value: null }
const NO_WORKSPACE: PublishFailure = 'no-workspace'
const NO_IDENTITY: PublishFailure = 'no-identity'
const no = (reason: PublishFailure, domain?: string): { ok: false; reason: PublishFailure; domain?: string } => ({
  ok: false,
  reason,
  ...(domain === undefined ? {} : { domain }),
})

export class PublishedService {
  private readonly accounts: Accounts
  private readonly operated: Operated
  private workspace: PublishedWorkspace | null = null
  private queue: Promise<unknown> = Promise.resolve()
  /** The publish, unpublish or signing again that runs, as its way to stop it. */
  private running: AbortController | null = null
  private progress: PublishProgress | null = null
  private readonly listeners = new Set<() => void>()
  private toldAt = -Infinity
  private toldLater: NodeJS.Timeout | null = null
  private readonly closing = new Set<Promise<void>>()
  private readonly unsubscribe: () => void
  private readonly unsubscribeCard: () => void
  private readonly leftListeners = new Set<(node: { root: string; title: string }, windows: readonly number[]) => void>()
  private stopped = false

  constructor(private readonly o: PublishedOptions) {
    this.accounts = new Accounts(o.dir, o.fetch)
    this.operated = new Operated({
      dir: o.dir,
      identity: o.identity,
      clientFor: (domain) => this.accounts.clientFor(domain),
      clock: o.clock,
      changed: () => {
        this.tell()
      },
    })
    // Subscribed before any keeper is, so another workspace's writes retire this one's keeper before it hears them.
    this.unsubscribe = o.onChangeSet(() => {
      this.follow()
    })
    this.unsubscribeCard = o.identity.onCard(() => {
      this.carryName()
    })
    this.openLater()
  }

  /** Hears each published node a window's own call moved to the Trash (`published:left`). */
  onLeft(listener: (node: { root: string; title: string }, windows: readonly number[]) => void): void {
    this.leftListeners.add(listener)
  }

  /** Hears each time the view changes. */
  onChanged(listener: () => void): void {
    this.listeners.add(listener)
  }

  /** `published:state`. */
  state(): PublishedView {
    const at = this.open()
    const local = readLocal(this.o.dir)
    const person = local.kind === 'identity' ? local.state.person : null
    return {
      on: true,
      defaultInstance: defaultInstance(this.o.env),
      accounts: person === null ? [] : this.accounts.all(person),
      name: local.kind === 'identity' ? (readCard(this.o.dir, local.state.person, local.known.removals)?.profile.name ?? null) : null,
      changed: at?.keeper.changed() ?? [],
      takenDown: at?.keeper.takenDown() ?? [],
      left: at?.keeper.left().length ?? 0,
      progress: this.progress,
      operates: person === null ? [] : this.operated.of(person),
    }
  }

  /** `published:look`: what the typed address answers, and the handle the person holds there. */
  look(typed: string): Promise<PublishingResult<InstanceLook>> {
    return this.inTurn(async () => {
      const domain = domainOf(typed)
      if (domain === null) return no('bad-address')
      const person = this.person()
      if (person === null) return no(NO_IDENTITY, domain)
      const seen = await this.accounts.look(domain, person)
      this.tell()
      return seen
    })
  }

  /** `published:claim`. */
  claim(domain: string, handle: string): Promise<PublishingResult<PublishAccount>> {
    return this.inTurn(async () => {
      const refused = await this.mayShare()
      const person = this.person()
      if (refused !== null || person === null) return no(refused ?? NO_IDENTITY, domain)
      const claimed = await this.accounts.claim(domain, handle, { identity: this.o.identity, person, at: this.o.clock() })
      if (claimed.ok) this.tell()
      return claimed
    })
  }

  /** `published:operator-claim`: the person looks after the instance at the typed address from now on. It waits for no publish, which it has nothing to do with. */
  async claimInstance(typed: string, code: string): Promise<PublishingResult<{ domain: string }>> {
    const domain = domainOf(typed)
    if (domain === null) return no('bad-address')
    const refused = await this.mayShare()
    const person = this.person()
    if (refused !== null || person === null) return no(refused ?? NO_IDENTITY, domain)
    const claimed = await this.operated.claim(domain, code, person)
    return claimed.ok ? { ok: true, value: { domain } } : claimed
  }

  /** `published:operator-order`. */
  async order(domain: string, order: OperatorOrder): Promise<PublishingResult<OperatorAnswer>> {
    const person = this.person()
    return person === null ? no(NO_IDENTITY, domain) : this.operated.order(domain, order, person)
  }

  /** `published:plan`: a reconcile, then what a publish of `root` would send. */
  async plan(root: string): Promise<PublishingResult<PublishPlan>> {
    const ground = this.ground()
    if (!ground.ok) return ground
    const { at, person } = ground.value
    const reconciled = await at.keeper.reconcile()
    if (!reconciled.ok && (reconciled.reason === 'no-account' || reconciled.reason === 'released')) {
      if (reconciled.domain !== undefined) this.accounts.forget(reconciled.domain)
      return reconciled
    }
    return this.inWorkspace(at, async () => {
      const domain = this.domainFor(at, root)
      // An instance that doesn't answer leaves no account to show, and the plan says so by `reachable`.
      const account = await this.accounts.ensure(domain, person)
      const watch = at.keeper.watch()
      try {
        const sender = await this.senderOn(at, person, domain)
        return await publishPlan({ ...sender, touched: watch.touched }, root, {
          account: account.ok ? account.value : null,
          reachable: reconciled.ok,
          kept: at.keeper.stateOf(root),
        })
      } finally {
        watch.stop()
      }
    })
  }

  /** `published:send`: Publish and Publish changes, as the window `windowId` asked, announced to nobody when `quiet`. */
  send(root: string, windowId: number, quiet = false): Promise<PublishingResult<{ address: string; sent: number; removed: number }>> {
    return this.alone(async (at, person, call) => {
      const refused = await this.mayShare()
      if (refused !== null) return no(refused)
      await at.keeper.reconcile()
      return this.inWorkspace(at, async () => {
        const domain = this.domainFor(at, root)
        const account = await this.accounts.ensure(domain, person)
        if (!account.ok) return account
        const watch = at.keeper.watch()
        try {
          const sender = await this.senderOn(at, person, domain, windowId)
          const sent = await send({ ...sender, touched: watch.touched }, root, { ...call, quiet })
          if (!sent.ok) return sent
          at.keeper.landed(root)
          const { fresh, changed, resigned, gone } = sent.value
          return { ok: true, value: { address: addressOf(domain, account.value.handle, root), sent: fresh + changed + resigned, removed: gone } }
        } finally {
          watch.stop()
        }
      })
    })
  }

  /** `published:unpublish-plan`. */
  unpublishPlan(root: string): Promise<PublishingResult<UnpublishPlan>> {
    return this.inTurn(async () => {
      const ground = this.ground()
      if (!ground.ok) return ground
      const { at, person } = ground.value
      return unpublishPlan(await this.senderOn(at, person, this.domainFor(at, root)), root)
    })
  }

  /** `published:unpublish`, as the window `windowId` asked. */
  unpublish(root: string, windowId: number): Promise<PublishingResult<{ removed: number }>> {
    return this.alone(async (at, person, call) => {
      await at.keeper.reconcile()
      return this.inWorkspace(at, async () => {
        const sender = await this.senderOn(at, person, this.domainFor(at, root), windowId)
        const down = await unpublish(sender, root, call)
        if (!down.ok) return down
        at.keeper.landed(root)
        return { ok: true, value: { removed: down.value.unpublished } }
      })
    })
  }

  /** `published:keep`: the mark written again on a node that lost it and is still public (D14). */
  keep(root: string, windowId: number): Promise<PublishingResult> {
    return this.inTurn(async () => {
      const at = this.open()
      const open = at?.getCtx() ?? null
      if (at === null || open === null) return no(NO_WORKSPACE)
      const row = readRoot(at.db, root)
      return inLine(open, (): PublishingResult => {
        const ctx = at.getCtx()
        if (ctx === null) return no(NO_WORKSPACE)
        const mark = markOf(ctx.db, root)
        if (row === null || mark === null || mark.trashed || mark.domain !== null) return no('not-published')
        try {
          this.o.asWindow(windowId, () => {
            setPublished(ctx, root, row.domain)
          })
        } catch (error) {
          // why: a node that can't carry the mark is the refusal itself.
          if (error instanceof AppError) return no('not-publishable')
          throw error
        }
        at.keeper.landed(root)
        return OK
      })
    })
  }

  /** `published:cancel`: the call that runs stops before its next write. */
  cancel(): PublishingResult {
    this.running?.abort()
    return OK
  }

  /** `published:list`. */
  list(offset: number, limit: number): PublishedList {
    const at = this.open()
    if (at === null) return { entries: [], total: 0 }
    const person = this.person()
    const accountOn = (domain: string): PublishAccount | null => (person === null ? null : this.accounts.on(domain, person))
    return publishedList(at.db, { stateOf: (root) => at.keeper.stateOf(root), accountOn }, offset, limit)
  }

  /** The instance `root` is public on by this computer's notes, null for none, undefined with no workspace or no identity (`../sharing/audience.ts`). */
  publicOn(root: string): string | null | undefined {
    const ground = this.ground()
    if (!ground.ok) return undefined
    const { at, person } = ground.value
    const open = (domain: string): boolean => {
      const owner = { domain, author: person }
      return holdsPublished(at.db, owner, root) && takedownOf(at.db, owner, root) === null
    }
    return this.usedBy(at, person).find(open) ?? null
  }

  /** The same once every instance the person uses was read again. Undefined where one can't be read, or where `said` is none this computer knows. */
  async publicNow(root: string, said: string | null): Promise<string | null | undefined> {
    const ground = this.ground()
    if (!ground.ok) return undefined
    const { at, person } = ground.value
    if (said !== null && !this.usedBy(at, person).includes(said)) return undefined
    const read = await at.keeper.reconcile()
    return read.ok && !at.retired.signal.aborted ? this.publicOn(root) : undefined
  }

  /**
   * The blocks a release of `root` holds, its own first, as a publish now would sign them: what the node's link for
   * viewing opens (`../sharing/link-release.ts`). It asks no instance, and writes nothing.
   */
  async release(root: string): Promise<PublishingResult<PublishedBlock[]>> {
    const ground = this.ground()
    if (!ground.ok) return ground
    const { at, person } = ground.value
    return this.inWorkspace(at, async () => {
      const owner = { domain: this.domainFor(at, root), author: person }
      const watch = at.keeper.watch()
      try {
        const isPublished = (id: string): boolean => holdsPublished(at.db, owner, id)
        const read = await readNode(this.o.getCtx, root, { author: person, isPublished, publishedAt: this.o.clock(), touched: watch.touched })
        return read.ok ? { ok: true, value: read.value.bodies } : read
      } finally {
        watch.stop()
      }
    })
  }

  /** `published:resign-plan` (4.9): a reconcile, then what `device` published on every instance the person uses, sorted against the notes. */
  async resignPlan(device: PublicKeyHex): Promise<PublishingResult<ResignPlan>> {
    const ground = this.ground()
    if (!ground.ok) return ground
    const { at, person } = ground.value
    await at.keeper.reconcile()
    return this.inWorkspace(at, () => resignPlan(this.resigner(at, person), device))
  }

  /**
   * `published:resign` (4.9): alone, as a publish is, after the reconcile that
   * comes before every write, what `device` published signed again or done as
   * `choice` says, then its removal. A reconcile after reads what the
   * instances now hold, so each published node is read again against it.
   */
  resign(device: PublicKeyHex, choice: ResignChoice, anyway: boolean): Promise<PublishingResult<ResignOutcome>> {
    return this.alone(async (at, person, call) => {
      await at.keeper.reconcile()
      const done = await this.inWorkspace(at, () => resign(this.resigner(at, person), device, choice, { anyway, call }))
      if (done.ok) await at.keeper.reconcile()
      return done
    })
  }

  /** Stops the service and retires its workspace. Answers once the cache is closed. */
  async stop(): Promise<void> {
    if (!this.stopped) {
      this.stopped = true
      this.unsubscribe()
      this.unsubscribeCard()
      this.leftListeners.clear()
      this.running?.abort()
      this.retire()
      if (this.toldLater !== null) clearTimeout(this.toldLater)
      this.listeners.clear()
    }
    await Promise.allSettled(this.closing)
  }

  /**
   * A new card of the display name (4.8): the view shows it, and each instance
   * the person holds an account on gets it at its turn. One that doesn't answer
   * gets it at the next reconcile.
   */
  private carryName(): void {
    this.tell()
    const at = this.open()
    const person = this.person()
    if (at === null || person === null) return
    for (const { domain } of this.accounts.all(person)) {
      void this.inWorkspace(at, () => at.keeper.cardChanged(domain)).catch((error: unknown) => {
        // why: the next reconcile carries the card; the error's name is logged alone.
        console.error(`[publish] the name was not sent (${error instanceof Error ? error.name : 'unknown'})`)
      })
    }
  }

  /** Runs `job` after every call before it. */
  private inTurn<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job)
    this.queue = next.catch(() => {
      // why: the caller of this call gets its failure; the queue only waits for it to end.
    })
    return next
  }

  /** `job` at its turn, unless another workspace opened meanwhile, whose cache may be closed by then. */
  private inWorkspace<T>(at: PublishedWorkspace, job: () => Promise<PublishingResult<T>>): Promise<PublishingResult<T>> {
    return this.inTurn(async () => (at.retired.signal.aborted ? no(NO_WORKSPACE) : job()))
  }

  /**
   * A publish, unpublish or signing again: one at a time, and `busy` for a
   * second while one runs. `job` takes its own turn in the queue, after the
   * reconcile that comes before every write (4.6).
   */
  private async alone<T>(job: (at: PublishedWorkspace, person: PublicKeyHex, call: Call) => Promise<PublishingResult<T>>): Promise<PublishingResult<T>> {
    if (this.running !== null) return no('busy')
    const running = new AbortController()
    this.running = running
    try {
      const ground = this.ground()
      if (!ground.ok) return ground
      const { at, person } = ground.value
      const call: Call = {
        signal: AbortSignal.any([running.signal, at.retired.signal]),
        progress: (progress) => {
          this.progress = progress
          this.tell()
        },
      }
      return await job(at, person, call)
    } finally {
      this.running = null
      this.progress = null
      this.tell()
    }
  }

  /** Why the person may put nothing public yet (D15), or null. */
  private async mayShare(): Promise<PublishFailure | null> {
    const view = await this.o.identity.view()
    if (!view.available || !('status' in view) || view.status === 'none') return NO_IDENTITY
    if (view.status === 'removed') return 'removed-here'
    if (view.status !== 'ready') return NO_IDENTITY
    if (view.locked) return 'locked'
    return view.sheetConfirmed ? null : 'sheet-unconfirmed'
  }

  private person(): PublicKeyHex | null {
    const local = readLocal(this.o.dir)
    return local.kind === 'identity' ? local.state.person : null
  }

  private ground(): PublishingResult<Ground> {
    const at = this.open()
    if (at === null) return no(NO_WORKSPACE)
    const person = this.person()
    return person === null ? no(NO_IDENTITY) : { ok: true, value: { at, person } }
  }

  /** The instance a call on `root` goes to: the one its mark names, else the one it was published to, else the first this computer uses. */
  private domainFor(at: PublishedWorkspace, root: string): string {
    const ctx = at.getCtx()
    const marked = ctx === null ? null : (markOf(ctx.db, root)?.domain ?? null)
    return marked ?? readRoot(at.db, root)?.domain ?? this.accounts.domains()[0] ?? defaultInstance(this.o.env)
  }

  /** What a call on the instance of `domain` works with, writing the notes as the window `windowId`. */
  private async senderOn(at: PublishedWorkspace, person: PublicKeyHex, domain: string, windowId?: number): Promise<Sender> {
    const removed = new Set((await this.o.identity.knownRemovals()).map((removal) => removal.subject))
    return {
      db: at.db,
      getCtx: at.getCtx,
      identity: this.o.identity,
      client: this.accounts.clientFor(domain),
      author: person,
      clock: this.o.clock,
      removed: (device) => removed.has(device),
      card: () => this.card(),
      ...(windowId === undefined ? {} : { asWindow: <T>(write: () => T): T => this.o.asWindow(windowId, write) }),
    }
  }

  /** Every instance the person uses: the ones this computer has used and the ones its published nodes name. */
  private usedBy(at: PublishedWorkspace, person: PublicKeyHex): string[] {
    const named = readRoots(at.db)
      .filter((root) => root.author === person)
      .map((root) => root.domain)
    return [...new Set([...this.accounts.domains(), ...named])]
  }

  /** What signing again on `at`'s workspace works with. */
  private resigner(at: PublishedWorkspace, person: PublicKeyHex): Resigner {
    return {
      db: at.db,
      getCtx: at.getCtx,
      identity: this.o.identity,
      clientFor: (domain) => this.accounts.clientFor(domain),
      author: person,
      domains: this.usedBy(at, person),
      card: () => this.card(),
      clock: this.o.clock,
    }
  }

  private card(): ReturnType<typeof readCard> {
    const local = readLocal(this.o.dir)
    return local.kind === 'identity' ? readCard(this.o.dir, local.state.person, local.known.removals) : null
  }

  /** The workspace's cache and keeper, made at the first ask after it opened. Null with none open. */
  private open(): PublishedWorkspace | null {
    const ctx = this.o.getCtx()
    const folder = ctx === null ? null : folderOf(ctx)
    if (this.workspace !== null && this.workspace.folder === folder) return this.workspace
    this.retire()
    if (folder === null || this.stopped) return null
    const opened = new PublishedWorkspace(folder, this.o.getCtx, {
      onChangeSet: this.o.onChangeSet,
      person: () => this.person(),
      domains: () => this.accounts.domains(),
      clientFor: (domain) => this.accounts.clientFor(domain),
      identity: this.o.identity,
      card: () => this.card(),
      told: () => {
        this.tell()
      },
      left: (node, windows) => {
        for (const listener of this.leftListeners) listener(node, windows)
      },
      clock: this.o.clock,
      inTurn: (job) => this.inTurn(job),
    })
    this.workspace = opened
    void this.start(opened)
    return opened
  }

  /** At an open: the keeper's reads, then the handles the person holds, which the view shows. */
  private async start(opened: PublishedWorkspace): Promise<void> {
    try {
      await opened.keeper.opened()
      const person = this.person()
      if (person === null || opened.retired.signal.aborted) return
      for (const domain of this.accounts.domains()) await this.accounts.ensure(domain, person)
      this.tell()
      await this.operated.learn(this.accounts.domains(), person)
    } catch (error) {
      // why: a failed open is read again at the next call; the error's name is logged alone.
      console.error(`[publish] the open failed (${error instanceof Error ? error.name : 'unknown'})`)
    }
  }

  /** The person's instance, named by another of their computers while the app runs (#2262): the handle they hold there is asked for, as an open asks. */
  async learnt(domain: string): Promise<void> {
    const person = this.person()
    if (person === null || this.stopped) return
    const account = await this.accounts.ensure(domain, person)
    if (account.ok) this.tell()
  }

  /** At each change set: another workspace's keeper is retired at once, and the open one's made once every listener has heard. */
  private follow(): void {
    const ctx = this.o.getCtx()
    if (this.workspace !== null && (ctx === null || folderOf(ctx) !== this.workspace.folder)) this.retire()
    if (this.workspace === null) this.openLater()
  }

  private openLater(): void {
    queueMicrotask(() => {
      try {
        if (!this.stopped) this.open()
      } catch (error) {
        // why: a cache that didn't open is tried again at the next call.
        console.error(`[publish] the cache did not open (${error instanceof Error ? error.name : 'unknown'})`)
      }
    })
  }

  private retire(): void {
    const retired = this.workspace
    if (retired === null) return
    this.workspace = null
    const closed = retired.retire(this.queue)
    this.closing.add(closed)
    void closed.finally(() => this.closing.delete(closed))
  }

  /** Tells the view changed: at once, or while a call reports its progress at most four times a second. */
  private tell(): void {
    if (this.stopped) return
    const wait = this.progress === null ? 0 : this.toldAt + PROGRESS_EVERY_MS - performance.now()
    if (wait > 0) {
      this.toldLater ??= setTimeout(() => {
        this.toldLater = null
        this.tell()
      }, wait)
      return
    }
    if (this.toldLater !== null) clearTimeout(this.toldLater)
    this.toldLater = null
    this.toldAt = performance.now()
    for (const listener of this.listeners) listener()
  }
}
