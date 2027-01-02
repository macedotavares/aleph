// The sharing channels and the service's start (docs/plans/shared-node.md,
// step 6): a window shares a node, makes and cancels an invitation, joins by
// a link, opens a shared node to edit it, sends its edits and its caret, and
// hears the other members' edits. Routing only: the logic is
// `sharing/service.ts`'s.
//
// No window asks which nodes are shared. Each time the service says something
// changed, every window is sent the whole state (`SharingState`: the shared
// nodes and the requests to join), and a window that loads is sent the last
// one once its page is parsed, before it asks anything, unless it held
// nothing. So a window in a workspace that shares nothing
// makes no call and is sent nothing as it opens (the budget's "open, index
// built"). A call that changes the state answers once the state it made has
// been sent, so the window that made it reads it at the answer.
//
// The channels are registered here with `handleFromApp`, outside the
// registry, as the identity's are: `ipc/failure.ts` writes a summary of a
// registry call's arguments to the log and the activity log records the
// registry's channels, and an invitation link is a secret that must reach
// neither. A call that fails logs the channel's name and the error's name
// alone, since an error's message could carry the link.
//
// Sharing off (wherever identity is off): each channel answers its fixed
// answer and nothing else is made, so no file reaches app data, no socket
// opens and no timer runs.

import type {
  MemberRole,
  NetworkAction,
  NetworkAnswer,
  SharedInvitation,
  SharedNodePresence,
  SharedNodeUpdate,
  SharingProfile,
  SharingResult,
  SharingState,
} from '@aleph/shared'
import { isRelayUrl } from '@aleph/shared'
import { onChangeSet } from './ipc/graph-changed.js'
import { handleFromApp } from './ipc/guard.js'
import type { Actor } from './identity/actor.js'
import type { Ctx } from './services/context.js'
import type { PublicNodes } from './sharing/audience.js'
import { sharingOn } from './sharing/gate.js'
import type { SystemSignals } from './sharing/line-watch.js'
import { onRoomsTaken } from './sharing/manifest.js'
import { SharingService, type SharingEvent } from './sharing/service.js'
import { withNames } from './sharing-names.js'
import type { WorkspaceJobs } from './workspace-jobs.js'

/** Another member's or another window's change to a node's document: `SharedNodeUpdate`. */
export const SHARING_UPDATE_CHANNEL = 'sharing:update'
/** Another member's caret in a node: `SharedNodePresence`. */
const SHARING_PRESENCE_CHANNEL = 'sharing:presence'
/** Sharing changed: the shared nodes, the requests to join, or what `sharing:profile` answers. It carries the whole `SharingState`. */
export const SHARING_CHANGED_CHANNEL = 'sharing:changed'

/** The environment variable that names the relay new nodes are shared through, until Settings holds one (D40). */
export const RELAY_URL_VARIABLE = 'ALEPH_RELAY_URL'

/** How long a quit waits for the service to write what it holds, in milliseconds. */
const STOP_WAIT_MS = 2000

/** What a window must offer: its id, and a way to be sent an event. */
interface WindowLike {
  webContents: { id: number; send: (channel: string, ...args: unknown[]) => void; isDestroyed?: () => boolean }
}

/** The window a call came from. */
interface Caller {
  sender: { id: number; once?: (event: 'destroyed', listener: () => void) => unknown }
}

export interface SharingStart {
  /** Where the people this person met are kept, their instance and how it is asked (`SharingDeps.people`). */
  people: { dir: string; home: () => string; held: () => boolean; hold: (domain: string) => void; fetch: typeof fetch }
  /** `app.getName()`: the channel the run belongs to. */
  appName: string
  env: Readonly<Record<string, string | undefined>>
  /** The relay Settings › Sharing keeps on this computer (D40). Absent in a test that needs none. */
  savedRelay?: { read: () => string | null; write: (url: string | null) => void }
  /** This computer as it signs (`identityActor` in `identity-ipc.ts`). */
  actor: () => Promise<Actor | null>
  /** The open workspace's context, null with none open. */
  getCtx: () => Ctx | null
  /** The open workspace's folder, or null with none open. */
  workspaceFolder: () => string | null
  /** Whether this computer writes the folder's files now (the session's `writesFiles`). */
  writesFiles: () => boolean
  /** The session's `takeSoon`: a node the workspace's document names was made in the index. */
  placed?: () => void
  /** `asWindow(NO_WINDOW, fn)` of `ipc/graph-changed.ts`. */
  asNoWindow: <T>(fn: () => T) => T
  /** `notifyGraphChanged` of `ipc/graph-changed.ts`. */
  announce: () => void
  /** The jobs process's host, which builds the document of a node of many rows; null before it starts. */
  jobs: () => WorkspaceJobs | null
  /** What the system says of this computer's line out (`system-signals.ts`). Absent in a test that needs none. */
  system?: SystemSignals
  /** This person's public nodes (`publicNodes` of `published-ipc.ts`). Absent in a test that needs none. */
  publicNodes?: PublicNodes
  windows: () => readonly WindowLike[]
}

const UNAVAILABLE: SharingResult<never> = { ok: false, reason: 'off' }
const FAILED: SharingResult<never> = { ok: false, reason: 'failed' }
const NO_PROFILE: SharingProfile = { ready: false, name: null, relay: null }

let running: SharingService | null = null
/** The windows whose closing is already heard. */
const heard = new Set<number>()
/** The state the windows were last sent, which a window that loads is sent too; null before the first. */
let last: SharingState | null = null
/** The windows being sent the state now, and how many changes the service has said there were, each of which is sent. */
let sending: Promise<void> | null = null
let changes = 0
/** Sends the state again once the first invitation it shows has ended, which no event of the service's marks. */
let ending: NodeJS.Timeout | null = null

/** How long after an invitation's end the windows are sent the state without it: past the second its end names. */
const ENDED_AFTER_MS = 1000

/** Logs that a channel failed, by its name and the error's name alone: a message could hold a link. */
function logFailure(channel: string, error: unknown): void {
  console.error(`[sharing] ${channel} failed (${error instanceof Error ? error.name : 'unknown'})`)
}

/** Registers `channel`: `job` through the running service, `fallback` when sharing is off or stopped, and `failed` when `job` fails. */
function route<T>(channel: string, fallback: T, job: (service: SharingService, args: unknown[], caller: Caller) => T | Promise<T>, failed: T = fallback): void {
  handleFromApp(channel, async (event, ...args: unknown[]) => {
    const service = running
    if (service === null) return fallback
    try {
      return await job(service, args, event)
    } catch (error) {
      // why: the error's name is logged and its message is not, since it could hold a link.
      logFailure(channel, error)
      return failed
    }
  })
}

/**
 * Registers a channel that answers a result: `off` with sharing off or stopped, `failed` when the call fails. It answers
 * once the windows have been sent the state the call made, so the window that made it reads that state at the answer.
 */
function act<T>(channel: string, job: (service: SharingService, args: unknown[]) => Promise<SharingResult<T>>): void {
  route<SharingResult<T>>(
    channel,
    UNAVAILABLE,
    async (s, args) => {
      const done = await job(s, args)
      await sent()
      return done
    },
    FAILED,
  )
}

const bytesOf = (value: unknown): Uint8Array => (value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer))

/** A window that opens a node is released when it goes, so nothing is sent to a window that is no more. */
function releaseWhenGone(service: SharingService, caller: Caller): void {
  const { id, once } = caller.sender
  if (heard.has(id) || once === undefined) return
  heard.add(id)
  once.call(caller.sender, 'destroyed', () => {
    heard.delete(id)
    service.release(id)
  })
}

/** The channels. With nothing running (sharing off, or stopped) each answers its fixed answer. */
function register(options: SharingStart): void {
  route<SharingProfile>('sharing:profile', NO_PROFILE, (s) => s.profile())
  act('sharing:set-name', (s, [name]) => s.setName(String(name)))
  act('sharing:set-relay', (_s, [url]) => Promise.resolve(setRelay(options, url)))
  route<string[]>('sharing:awaited', [], (s) => s.awaited())
  route<SharingResult<{ online: boolean }>>(
    'sharing:reach',
    UNAVAILABLE,
    async (s, _args, caller) => {
      const reached = await s.reach(caller.sender.id)
      if (reached.ok) releaseWhenGone(s, caller)
      return reached
    },
    FAILED,
  )
  route<null>('sharing:unreach', null, (s, _args, caller) => {
    s.unreach(caller.sender.id)
    return null
  })
  route<NetworkAnswer>(
    'sharing:network',
    UNAVAILABLE,
    async (s, [action]) => {
      const answer = await s.network(action as NetworkAction)
      await sent()
      return answer
    },
    FAILED,
  )
  act('sharing:share', (s, [node]) => s.share(String(node)))
  act<{ link: string; invitation: SharedInvitation }>('sharing:invite', (s, [node]) => s.invite(String(node)))
  act('sharing:cancel-invite', (s, [node, invitation]) => s.cancelInvite(String(node), String(invitation)))
  act('sharing:join', (s, [link]) => s.join(String(link)))
  route<null>('sharing:dismiss-join', null, async (s, [room]) => {
    await s.dismissJoin(String(room))
    await sent()
    return null
  })
  route<{ snapshot: Uint8Array; role: MemberRole } | null>('sharing:open', null, (s, [node], caller) => {
    const opened = s.open(String(node), caller.sender.id)
    if (opened !== null) releaseWhenGone(s, caller)
    return opened
  })
  route<null>('sharing:close', null, (s, [node], caller) => {
    s.release(caller.sender.id, String(node))
    return null
  })
  route<null>('sharing:update', null, (s, [node, bytes], caller) => {
    s.update(String(node), caller.sender.id, bytesOf(bytes))
    return null
  })
  route<string[]>('sharing:later', [], (s, [node, since, rows]) => s.later(String(node), bytesOf(since), Array.isArray(rows) ? rows.map(String) : []))
  route<null>('sharing:presence', null, (s, [node, bytes]) => {
    s.presence(String(node), bytesOf(bytes))
    return null
  })
}

/**
 * The relay Settings › Sharing sets (D40): an address the app connects to, or
 * nothing to fall back to the environment's. Refused as `no-relay` for any
 * other text, so nothing unusable is kept. The windows read the profile again.
 */
function setRelay(options: SharingStart, value: unknown): SharingResult {
  const url = typeof value === 'string' ? value.trim() : ''
  if (url !== '' && !isRelayUrl(url)) return { ok: false, reason: 'no-relay' }
  if (options.savedRelay === undefined) return { ok: false, reason: 'failed' }
  options.savedRelay.write(url === '' ? null : url)
  tell(options.windows, { kind: 'changed' })
  return { ok: true }
}

const liveOf = (windows: SharingStart['windows']): WindowLike[] => windows().filter((win) => win.webContents.isDestroyed?.() !== true)

/** Whether `state` shows a window anything: a window that loads isn't sent one that shows nothing. */
const showsAnything = (state: SharingState | null): state is SharingState =>
  state !== null && [state.nodes, state.joins, state.requests, state.people, state.ended].some((held) => held.length > 0)

/** The state as the service holds it now, each member named from their card, sent to every window. */
async function sendState(windows: SharingStart['windows']): Promise<void> {
  const service = running
  if (service === null) return
  const state = await service.state()
  const named: SharingState = { ...state, nodes: withNames(service, state.nodes) }
  // Stopped meanwhile: the windows were sent nothing more, as a stopped service sends nothing.
  if (running !== service) return
  last = named
  for (const win of liveOf(windows)) win.webContents.send(SHARING_CHANGED_CHANNEL, named)
  sendAtFirstEnd(named, windows)
}

/** Sends the windows the state again as the first invitation in `state` ends, since an ended one is no longer shown. */
function sendAtFirstEnd(state: SharingState, windows: SharingStart['windows']): void {
  if (ending !== null) clearTimeout(ending)
  ending = null
  const ends = state.nodes.flatMap((node) => node.invitations.map((invitation) => Date.parse(invitation.ends_at)))
  if (ends.length === 0) return
  ending = setTimeout(
    () => {
      ending = null
      sendSoon(windows)
    },
    Math.max(0, Math.min(...ends) - Date.now()) + ENDED_AFTER_MS,
  )
  // An invitation's end keeps no quit waiting.
  ending.unref()
}

/** Sends the windows the state, once at a time: a change that comes while it is sent sends it again after, so the last change always reaches them. */
function sendSoon(windows: SharingStart['windows']): void {
  changes += 1
  sending ??= sendEveryChange(windows)
}

/**
 * Sends the state until it was sent after the last change. The loop lets go of `sending` in the same turn as it finds
 * no change left, so a change in any later turn starts a loop of its own.
 */
async function sendEveryChange(windows: SharingStart['windows']): Promise<void> {
  let upTo = -1
  while (upTo !== changes) {
    upTo = changes
    try {
      await sendState(windows)
    } catch (error) {
      // why: the windows keep the state they were sent last, and the next change sends it again; the error's name is logged and its message is not.
      logFailure('the state', error)
    }
  }
  sending = null
}

/** Settles once the windows have been sent every change made so far. */
const sent = (): Promise<void> => sending ?? Promise.resolve()

/**
 * A window loaded (the app's first, another, or one that reloaded): it is sent the state the windows were sent last,
 * since it was sent nothing before. Not where that showed nothing, which a window holds from its start.
 */
export function sharingWindowLoaded(win: WindowLike): void {
  if (running === null || !showsAnything(last) || win.webContents.isDestroyed?.() === true) return
  win.webContents.send(SHARING_CHANGED_CHANNEL, last)
}

/** An event of the service, sent to the windows it names, or to every window. */
function tell(windows: SharingStart['windows'], event: SharingEvent): void {
  if (event.kind === 'changed') {
    sendSoon(windows)
    return
  }
  const live = liveOf(windows)
  const to = new Set(event.to)
  for (const win of live) {
    if (!to.has(win.webContents.id)) continue
    if (event.kind === 'update') win.webContents.send(SHARING_UPDATE_CHANNEL, { node: event.node, update: event.update } satisfies SharedNodeUpdate)
    else win.webContents.send(SHARING_PRESENCE_CHANNEL, event.presence satisfies SharedNodePresence)
  }
}

/** The relay new nodes are shared through: Settings' own, else the environment's, when it is an address the app connects to. */
function relayOf(env: SharingStart['env'], saved: string | null): string | null {
  const url = saved ?? env[RELAY_URL_VARIABLE]
  return url !== undefined && isRelayUrl(url) ? url : null
}

/**
 * Registers the sharing channels. With the gate off they answer the fixed
 * answers and nothing else is made. With it on the service is made, and it
 * follows the open workspace from then on (`settleSharing`).
 */
export function startSharing(options: SharingStart): void {
  if (sharingOn(options.appName, options.env)) {
    const service = new SharingService({
      on: true,
      actor: options.actor,
      getCtx: options.getCtx,
      folder: options.workspaceFolder,
      writesFiles: options.writesFiles,
      ...(options.placed === undefined ? {} : { placed: options.placed }),
      relayUrl: () => relayOf(options.env, options.savedRelay?.read() ?? null),
      asNoWindow: options.asNoWindow,
      announce: options.announce,
      onChange: onChangeSet,
      jobs: options.jobs,
      people: options.people,
      ...(options.publicNodes === undefined ? {} : { publicNodes: options.publicNodes }),
      ...(options.system === undefined ? {} : { system: options.system }),
      emit: (event) => {
        tell(options.windows, event)
      },
    })
    running = service
    // A room another of the person's computers named reached the index: the service follows it.
    onRoomsTaken(settleSharing)
    settleSharing()
  }
  register(options)
}

/** The workspace opened, closed or was read again, or the identity changed: the service follows. */
export function settleSharing(): void {
  const service = running
  if (service === null) return
  service.settle().catch((error: unknown) => {
    // why: a workspace the service couldn't follow is tried again at its next call; the error's name is logged and its message is not.
    logFailure('the workspace', error)
  })
}

/** Which of this person's nodes are public moved, or an instance was read again: what a release to a link holds may read otherwise. */
export function publicNotesMoved(): void {
  settleSharing()
  running?.publicMoved()
}

/**
 * Stops the service: the rows that wait are written into the index, every
 * document is saved and every line closes. Call it before the workspace
 * closes; it settles within two seconds whatever the service does. Every
 * later call answers as if sharing were off.
 */
export async function stopSharing(): Promise<void> {
  const service = running
  running = null
  heard.clear()
  last = null
  if (ending !== null) clearTimeout(ending)
  ending = null
  if (service === null) return
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, STOP_WAIT_MS)
  })
  try {
    await Promise.race([service.stop(), late])
  } catch (error) {
    // why: a quit goes on whatever the service's stop met; the error's name is logged and its message is not.
    logFailure('the stop', error)
  } finally {
    clearTimeout(timer)
  }
}
