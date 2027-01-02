// The publishing channels and their start (docs/plans/n4-publish.md, 4.11 and
// step 10), in the pattern of `identity-ipc.ts`. Routing only: the logic is
// `published/service.ts`'s. The channels are registered with `handleFromApp`,
// outside the registry, so their arguments are checked
// (`@aleph/shared`'s `ipc-arguments.ts`) and reach neither the log nor the
// activity log. Each answers a result with a reason, never a thrown message.
//
// Publishing is on exactly where identity is (D16). Off, `published:state`
// answers `on: false` and every other channel `off`, and nothing else is made.

import { join } from 'node:path'
import { DEFAULT_INSTANCE, now, type OperatorOrder, type PublishedBlock, type PublishedView, type PublishingResult, type ResignChoice } from '@aleph/shared'
import { identityOn } from './identity/gate.js'
import type { IdentityService } from './identity/service.js'
import { asWindow, onChangeSet } from './ipc/graph-changed.js'
import { handleFromApp } from './ipc/guard.js'
import { PublishedService } from './published/service.js'
import type { Ctx } from './services/context.js'

/** The event that tells the windows the view changed. It carries nothing: a window asks `published:state`. */
export const PUBLISHED_CHANGED_CHANNEL = 'published:changed'
/** The event that tells a window its own gesture moved a published node to the Trash, with `{ root, title }`. */
const PUBLISHED_LEFT_CHANNEL = 'published:left'

export interface PublishedStart {
  /** The app's data folder; the identity and `instances.json` are under its `identity/`. */
  dataDir: string
  /** `app.getName()`: the channel the run belongs to. */
  appName: string
  env: Readonly<Record<string, string | undefined>>
  /** Electron's `net.fetch`. */
  fetch: typeof fetch
  getCtx: () => Ctx | null
  /** Called each time the view changed: a handle claimed among them. */
  changed?: () => void
  /** The running identity service (`identityService` of `identity-ipc.ts`). */
  identity: Promise<IdentityService | null>
  windows: () => ReadonlyArray<{ webContents: { id: number; send: (channel: string, ...args: unknown[]) => void } }>
}

const OFF: PublishingResult<never> = { ok: false, reason: 'off' }
const FAILED: PublishingResult<never> = { ok: false, reason: 'internal' }
const OFF_VIEW: PublishedView = {
  on: false,
  defaultInstance: DEFAULT_INSTANCE,
  accounts: [],
  name: null,
  changed: [],
  takenDown: [],
  left: 0,
  progress: null,
  operates: [],
}

interface Running {
  service: Promise<PublishedService | null>
  /** The service once it is made. */
  made?: PublishedService
  stopped: boolean
}

let running: Running | null = null

/** Logs that a channel failed, by its name and the error's name alone: a message could hold a node's text. */
function logFailure(channel: string, error: unknown): void {
  console.error(`[publish] ${channel} failed (${error instanceof Error ? error.name : 'unknown'})`)
}

/** A call's arguments, with the window that made it. */
interface Asked {
  args: unknown[]
  window: number
}

/** Registers `channel`: `job` through the running service, `off` when publishing is off, stopped or could not start. */
function route<T>(channel: string, answers: { off: T; failed: T }, job: (service: PublishedService, asked: Asked) => T | Promise<T>): void {
  handleFromApp(channel, async (event, ...args: unknown[]) => {
    const current = running
    if (current === null) return answers.off
    try {
      const service = await current.service
      return service === null ? answers.off : await job(service, { args, window: event.sender.id })
    } catch (error) {
      // why: the window gets a reason, never a thrown message.
      logFailure(channel, error)
      return answers.failed
    }
  })
}

/** A channel that answers a `PublishingResult`. */
function call<T>(channel: string, job: (service: PublishedService, asked: Asked) => PublishingResult<T> | Promise<PublishingResult<T>>): void {
  route<PublishingResult<T>>(channel, { off: OFF, failed: FAILED }, job)
}

/** The channels. The arguments have passed their checks, so each is read as its type. */
function register(): void {
  route<PublishedView>('published:state', { off: OFF_VIEW, failed: OFF_VIEW }, (s) => s.state())
  call('published:look', (s, { args }) => s.look(String(args[0])))
  call('published:claim', (s, { args }) => s.claim(String(args[0]), String(args[1])))
  call('published:operator-claim', (s, { args }) => s.claimInstance(String(args[0]), String(args[1])))
  call('published:operator-order', (s, { args }) => s.order(String(args[0]), args[1] as OperatorOrder))
  call('published:plan', (s, { args }) => s.plan(String(args[0])))
  call('published:send', (s, { args, window }) => s.send(String(args[0]), window, args[1] === true))
  call('published:unpublish-plan', (s, { args }) => s.unpublishPlan(String(args[0])))
  call('published:unpublish', (s, { args, window }) => s.unpublish(String(args[0]), window))
  call('published:keep', (s, { args, window }) => s.keep(String(args[0]), window))
  call('published:cancel', (s) => s.cancel())
  route<unknown>('published:list', { off: OFF, failed: FAILED }, (s, { args }) => s.list(Number(args[0]), Number(args[1])))
  call('published:resign-plan', (s, { args }) => s.resignPlan(String(args[0])))
  call('published:resign', (s, { args }) => s.resign(String(args[0]), args[1] as ResignChoice, args[2] === true))
}

function makeService(options: PublishedStart, identity: IdentityService): PublishedService {
  const service = new PublishedService({
    dir: join(options.dataDir, 'identity'),
    getCtx: options.getCtx,
    identity,
    fetch: options.fetch,
    env: options.env,
    clock: now,
    onChangeSet,
    asWindow,
  })
  service.onChanged(() => {
    options.changed?.()
    for (const win of options.windows()) win.webContents.send(PUBLISHED_CHANGED_CHANNEL)
  })
  service.onLeft((node, from) => {
    for (const win of options.windows()) if (from.includes(win.webContents.id)) win.webContents.send(PUBLISHED_LEFT_CHANNEL, node)
  })
  return service
}

/**
 * This person's public nodes, for the sharing service, which tells the people in a shared one (`sharing/audience.ts`),
 * and what a release of a node holds, for a link that lets people view (`sharing/link-release.ts`).
 * The service is made once the identity is read, so until then there are no notes to read.
 */
export const publicNodes = {
  on: (node: string): string | null | undefined => running?.made?.publicOn(node),
  read: (node: string, said: string | null): Promise<string | null | undefined> => running?.made?.publicNow(node, said) ?? Promise.resolve(undefined),
  release: (node: string): Promise<PublishingResult<PublishedBlock[]>> => running?.made?.release(node) ?? Promise.resolve(OFF),
}

/** Registers the publishing channels, and with publishing on makes the service once the identity service is made. */
export function startPublished(options: PublishedStart): void {
  if (identityOn(options.appName, options.env)) {
    const current: Running = { service: Promise.resolve(null), stopped: false }
    running = current
    current.service = options.identity
      .then((identity) => (identity === null || current.stopped ? null : (current.made = makeService(options, identity))))
      .catch((error: unknown) => {
        // why: no service means publishing answers as if it were off.
        logFailure('the start', error)
        return null
      })
  }
  register()
}

/** Another computer of the person's named `domain` as their instance: the handle they hold there shows from now on, with no restart. */
export function learnInstance(domain: string): void {
  void running?.service
    .then((service) => service?.learnt(domain))
    .catch((error: unknown) => {
      // why: the next open of the workspace asks again.
      logFailure('the instance learnt', error)
    })
}

/** Stops the service. Every later call answers as if publishing were off. */
export function stopPublished(): void {
  const current = running
  running = null
  if (current === null) return
  current.stopped = true
  void current.service.then((service) => service?.stop())
}
