// The channels of other people's published nodes and their start
// (docs/plans/n5-remote-nodes.md, §4.1 to §4.5 and step 7), in the pattern of
// `published-ipc.ts`. Routing only: the logic is `remote/service.ts`'s. The
// channels are registered with `handleFromApp`, so their arguments are checked
// (`@aleph/shared`'s `ipc-arguments.ts`), and each answers a value, never a
// thrown message.
//
// Reading is on where publishing is (`remote/gate.ts`). Off, only
// `remote:state` is registered, and it answers that reading is off. On, each
// workspace gets a service of its own, made at its first call, whose
// `remote.db` sits beside its index; another workspace opening closes it.

import { join } from 'node:path'
import { now, type RemoteCheck, type RemoteHead, type RemoteReference, type RemoteResolved, type RemoteUnder, type RemoteView } from '@aleph/shared'
import { sendNodeChange } from './ipc/graph-changed.js'
import { handleFromApp } from './ipc/guard.js'
import { folderOf } from './published/workspace.js'
import { allow, allowed, instancesOf } from './remote/allowed.js'
import { remoteClientOf } from './remote/client.js'
import { readingOn } from './remote/gate.js'
import { ownOf } from './remote/own.js'
import { startIndexThread } from './remote/index-builds.js'
import { makeRemote, type RemoteService, type YesList } from './remote/service.js'
import type { Ctx } from './services/context.js'

/** The event that tells the windows a node's kept copy or state changed, with its reference. */
const REMOTE_CHANGED_CHANNEL = 'remote:changed'
/** The event every window keeps the workspace's settings by, which the yes list is part of. */
const SETTINGS_CHANGED_CHANNEL = 'aleph:workspace-settings-changed'

export interface RemoteStart {
  /** The app's data folder; the identity is under its `identity/`. */
  dataDir: string
  /** `app.getName()`: the channel the run belongs to. */
  appName: string
  env: Readonly<Record<string, string | undefined>>
  /** Electron's `net.fetch`. */
  fetch: typeof fetch
  getCtx: () => Ctx | null
  /** The open workspace's folder, which holds its settings, or null with none open. */
  workspaceFolder: () => string | null
  /** The built file of the thread that makes the nodes' indexes; without it they are made on this process, as in the tests. */
  indexWorker?: string
  windows: () => ReadonlyArray<{ webContents: { send: (channel: string, ...args: unknown[]) => void } }>
}

/** The reading service of the workspace open now, for the app's own reads about another person's node (`ipc/node-calls.ts`); null with reading off or no workspace open. */
export function remoteNodes(): RemoteService | null {
  return start === null ? null : serviceNow(start)
}

const OFF_VIEW: RemoteView = { on: false, instances: {} }
const NO_ROWS: RemoteUnder = { fields: [], rows: [], total: 0, over: 'none' }

/** The service of the workspace open now, by its index folder. */
interface Open {
  dir: string
  service: RemoteService
}

let start: RemoteStart | null = null
let open: Open | null = null

/** Logs that a channel failed, by its name and the error's name alone: a message could hold another person's text. */
function logFailure(channel: string, error: unknown): void {
  console.error(`[remote] ${channel} failed (${error instanceof Error ? error.name : 'unknown'})`)
}

function tellWindows(on: RemoteStart, channel: string, ...args: unknown[]): void {
  for (const win of on.windows()) win.webContents.send(channel, ...args)
}

/** The yes list of the workspace in `folder`, each answer written in the workspace's turn and told to every window. */
function yesListIn(on: RemoteStart, folder: string): YesList {
  return {
    all: () => instancesOf(folder),
    allowed: (domain) => allowed(folder, domain),
    allow(domain, yes) {
      const write = (): void => {
        if (on.workspaceFolder() !== folder) return
        tellWindows(on, SETTINGS_CHANGED_CHANNEL, allow(folder, domain, yes))
      }
      const line = on.getCtx()?.line
      if (line === undefined) write()
      else void line.turn(write)
    },
  }
}

/** The service of the workspace open now, made at its first call, or null with none open. */
function serviceNow(on: RemoteStart): RemoteService | null {
  const ctx = on.getCtx()
  const folder = on.workspaceFolder()
  if (ctx === null || folder === null) return null
  const dir = folderOf(ctx)
  if (open?.dir === dir) return open.service
  if (open !== null) void open.service.close()
  const service = makeRemote({
    dir,
    clientOf: remoteClientOf(on.fetch),
    now,
    own: ownOf({ identityDir: join(on.dataDir, 'identity'), db: () => (on.getCtx() === ctx ? ctx.db : null) }),
    yes: yesListIn(on, folder),
    changed: (reference) => {
      tellWindows(on, REMOTE_CHANGED_CHANNEL, reference)
    },
    rowsChanged: sendNodeChange,
    ...(on.indexWorker === undefined ? {} : { builds: startIndexThread(on.indexWorker) }),
  })
  open = { dir, service }
  return service
}

/** Registers `channel`: `job` through the open workspace's service, and `none` of the arguments with no workspace open or when it fails. */
function route<T>(channel: string, none: (args: unknown[]) => T, job: (service: RemoteService, args: unknown[]) => T | Promise<T>): void {
  handleFromApp(channel, async (_event, ...args: unknown[]) => {
    try {
      const on = start
      const service = on === null ? null : serviceNow(on)
      return service === null ? none(args) : await job(service, args)
    } catch (error) {
      // why: the window gets a value it can show, never a thrown message.
      logFailure(channel, error)
      return none(args)
    }
  })
}

/** The channels. The arguments have passed their checks, so each is read as its type. */
function register(): void {
  const noAnswer = ([reference]: unknown[]): RemoteHead => ({
    reference: reference as RemoteReference,
    state: 'unreachable',
    row: null,
    name: null,
    author: null,
    readAt: null,
  })
  const noResolve: RemoteResolved = { ok: false, failure: 'unreachable', domain: null, handle: null }
  route<RemoteView>(
    'remote:state',
    () => ({ on: true, instances: {} }),
    (s) => s.state(),
  )
  route<RemoteResolved>(
    'remote:resolve',
    () => noResolve,
    (s, [text]) => s.resolve(String(text)),
  )
  route<RemoteHead>('remote:head', noAnswer, (s, [reference]) => s.head(reference as RemoteReference))
  route<RemoteCheck>(
    'remote:check',
    (args) => ({ head: noAnswer(args), outcome: 'failed' }),
    (s, [reference]) => s.check(reference as RemoteReference),
  )
  route<RemoteUnder>(
    'remote:under',
    () => NO_ROWS,
    (s, [reference, parentId, from]) => s.under(reference as RemoteReference, String(parentId), Number(from)),
  )
  route<RemoteView>(
    'remote:allow',
    () => OFF_VIEW,
    (s, [domain, yes]) => s.allow(String(domain), yes === true),
  )
}

/** Registers the reading channels: all of them with reading on, and `remote:state` alone, answering off, with it off. */
export function startRemote(options: RemoteStart): void {
  if (!readingOn(options.appName, options.env)) {
    handleFromApp('remote:state', () => OFF_VIEW)
    return
  }
  start = options
  register()
}

/** Closes the open workspace's service. Every later call answers as with no workspace open. */
export function stopRemote(): Promise<void> {
  start = null
  const closing = open?.service.close() ?? Promise.resolve()
  open = null
  return closing
}
