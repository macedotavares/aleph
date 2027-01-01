// A person's computers over copies of one folder, for the tests that cross a shared node with a session
// (`electron/main/shared-other-computer.test.ts`, `electron/main/shared-unplaced.test.ts`): each computer is a
// session over its copy, with its own app data, and a sharing service wired to it as the app wires them.
//
// The test file mocks `electron` itself (`vi.mock`), since a mock holds for the file that declares it.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { present, type NetworkRequest } from '@aleph/shared'
import type { Device, Key } from '../../relay/src/test-support/parties.js'
import type { Actor } from '../electron/main/identity/actor.js'
import { asWindow, onChangeSet } from '../electron/main/ipc/graph-changed.js'
import { writeFolderText } from '../electron/main/org-sync/test-support.js'
import type { Ctx } from '../electron/main/services/context.js'
import { onRoomsTaken } from '../electron/main/sharing/manifest.js'
import { webSocket, type RelaySocket, type Wait } from '../electron/main/sharing/relay-client.js'
import { SharingService } from '../electron/main/sharing/service.js'
import { nobody, quickWait, testActor } from '../electron/main/sharing/test-support.js'
import { createWorkspaceSession, type WorkspaceSession } from '../electron/main/workspace-session.js'
import { FolderSync } from './folder-sync.js'
import { waitUntil, watchArmed } from './session-waits.js'

/** A computer: its session over its copy of the folder, and its sharing service. */
export interface Computer {
  session: WorkspaceSession
  service: SharingService
  /** Its copy of the workspace's folder. */
  dir: string
  /** Its app data. */
  app: string
  /** Who it signs as, with the key store that seals what it keeps. */
  actor: Actor
  notes: string[]
  /** Run around each write the sharing service makes with no window, where a test sets them: the moments a stop could fall on. */
  around: { before?: () => void; after?: () => void }
  /** Cuts its lines to the relay, and keeps it from dialling again until `online`. */
  offline(): void
  online(): void
}

/** What every computer of a test shares. */
export interface Computers {
  /** The temporary folder that holds each computer's app data, `app-<name>`. */
  root: string
  /** The relay's address. */
  relay: string
  /** The person the computers are of, and the name on their card. */
  person: Key
  name: string
  /** The computers made, and what stops their listeners, for the test to close. */
  made: Computer[]
  listeners: Array<() => void>
  /** The git History runs; without it no history is kept. */
  git?: string
  /** The instance the person holds a handle on (`testInstance`), where a node shared with it is left in their inbox. Without it they hold none. */
  instance?: typeof fetch
  /** The services' timer, in place of the one that passes every wait in a fiftieth of its time. */
  wait?: Wait
}

export const ctxOf = (one: Computer): Ctx => present(one.session.getCtx())

/** Waits until `check` holds, and fails with `what` when it never does. */
export const until = (what: string, check: () => boolean, ms = 20_000): Promise<void> =>
  waitUntil(check, ms, 25).catch(() => {
    throw new Error(`timed out waiting until ${what}`)
  })

/** The one node shared with the person that waits for their word on `one`, once its inbox holds the invitation. */
export async function requestOn(one: Computer): Promise<NetworkRequest> {
  let found: NetworkRequest | undefined
  for (let tries = 0; tries < 400 && found === undefined; tries++) {
    await one.service.inbox()
    ;[found] = (await one.service.state()).requests
    if (found === undefined) await new Promise((resolve) => setTimeout(resolve, 25))
  }
  if (found === undefined) throw new Error('timed out waiting until the request is in the inbox')
  return found
}

/** `one`'s yes to `request`. */
export const acceptOn = (one: Computer, { room, from }: NetworkRequest) => one.service.network({ do: 'accept', room, from: from.person })

/**
 * A computer over the copy of the folder in `dir`, signing as `device`, its app data in `app-<name>` under the test's
 * root. `again` is the actor of the computer as it ran before, for one started again on the same app data: its key
 * store opens what that run sealed, as the system's does across two runs of the app.
 */
export async function startComputer(
  all: Computers,
  name: string,
  dir: string,
  device: Device,
  options: Parameters<typeof testActor>[3] = {},
  again?: Actor,
): Promise<Computer> {
  const actor: Actor = again ?? testActor(all.person, device, all.name, options)
  const app = join(all.root, `app-${name}`)
  const notes: string[] = []
  const around: Computer['around'] = {}
  const sockets = new Set<RelaySocket>()
  let cut = false
  // The app settles its sharing service at each reload and at each change of the workspace's status (`index.ts`).
  const settle = (): void => void service.settle()
  const session = createWorkspaceSession(
    app,
    'build-1',
    undefined,
    settle,
    undefined,
    all.git ?? null,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    settle,
  )
  const service = new SharingService({
    on: true,
    actor: () => Promise.resolve(actor),
    getCtx: () => session.getCtx(),
    folder: () => (session.getStatus().status === 'ready' ? session.getStatus().dir : null),
    writesFiles: () => session.writesFiles(),
    relayUrl: () => all.relay,
    asNoWindow: (fn) => {
      around.before?.()
      try {
        return asWindow(-1, fn)
      } finally {
        around.after?.()
      }
    },
    announce: () => undefined,
    onChange: onChangeSet,
    emit: () => undefined,
    // On an instance the person holds a handle, so a node shared with it waits in their inbox for each of their computers.
    people: all.instance === undefined ? nobody(app) : { ...nobody(app), held: () => true, fetch: all.instance },
    dial: (url) => {
      if (cut) throw new Error('offline')
      const socket = webSocket(url)
      sockets.add(socket)
      return socket
    },
    wait: all.wait ?? quickWait,
    log: (line) => notes.push(line),
    placed: () => {
      session.takeSoon()
    },
  })
  // And when another computer's writes name a shared node's room (`sharing-ipc.ts`).
  all.listeners.push(
    onRoomsTaken((folder) => {
      if (folder === dir) settle()
    }),
  )
  session.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
  const offline = (): void => {
    cut = true
    for (const socket of sockets) socket.close()
    sockets.clear()
  }
  const online = (): void => {
    cut = false
  }
  const made = { session, service, dir, app, actor, notes, around, offline, online }
  all.made.push(made)
  await watchArmed(dir)
  await service.settle()
  return made
}

/** One computer of a pair: the key it signs with, and what its actor is told. */
type Seat = readonly [device: Device, options?: Parameters<typeof testActor>[3]]

/**
 * Two computers of the test's person over two copies of a folder that holds `workspace`, with a sync service between
 * the copies: the `desktop` over the first copy, started before the service runs, and the `laptop` over the second.
 */
export async function twoSynced(
  all: Computers,
  workspace: string,
  seats: readonly [Seat, Seat],
): Promise<{ desktop: Computer; laptop: Computer; dirs: readonly [string, string]; sync: FolderSync }> {
  const dirs = [join(all.root, 'copy-a'), join(all.root, 'copy-b')] as const
  for (const dir of dirs) mkdirSync(dir, { recursive: true })
  writeFolderText(dirs[0], workspace)
  const sync = new FolderSync(dirs, 0, all.root)
  sync.step()
  const desktop = await startComputer(all, 'desktop', dirs[0], ...seats[0])
  sync.step()
  sync.start()
  const laptop = await startComputer(all, 'laptop', dirs[1], ...seats[1])
  return { desktop, laptop, dirs, sync }
}
