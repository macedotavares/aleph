// The identity channels and their start (docs/plans/n1-identity.md, 4.5, D19
// and D22): the window reads the view, sets up, recovers, asks for approval,
// approves and removes, brings a removed computer that holds the key back or
// forgets the key there, sets the display name (docs/plans/n4-publish.md,
// section 4.11), and is told when the view changes. Routing only: the logic is
// `identity/service.ts`'s.
//
// The channels are registered here with `handleFromApp`, outside the registry
// (D22): `ipc/failure.ts` writes a summary of a registry call's arguments to
// the log and the activity log records the registry's channels, and a typed
// word or a passphrase must reach neither. For the same reason a channel
// answers a wrong word or passphrase as a result with a reason, and a call
// that fails some other way answers `unavailable` and logs the error's name
// alone, since an error's message could carry what was typed.
//
// Identity off (the release channel, and the dev channel without
// `ALEPH_IDENTITY=1`): the channels answer the fixed answers of 4.5, and
// nothing else is made, so no file reaches app data and no timer runs.

import { join } from 'node:path'
import { now, type DevicePlatform, type IdentityResult, type IdentityView } from '@aleph/shared'
import { handleFromApp } from './ipc/guard.js'
import type { Actor } from './identity/actor.js'
import { identityOn } from './identity/gate.js'
import { folderCarrier } from './identity/folder-carrier.js'
import { chooseStore, type SafeStorageCalls } from './identity/key-store.js'
import { IdentityService } from './identity/service.js'
import { readKeystore, UNREADABLE } from './identity/store.js'
import { auditScope } from './audit.js'
import { RELEASE_NAME } from './channel.js'

/** How often the service looks at the open workspace's folder, in milliseconds (4.4, The tick). */
export const IDENTITY_TICK_MS = 5000

/** The event that tells the windows the view changed. It carries nothing: a window asks `identity:state`. */
export const IDENTITY_CHANGED_CHANNEL = 'identity:changed'

/** The longest label a device carries in a request (`identity/documents.ts`). */
const LABEL_LIMIT = 64

/** What a window must offer: a way to be sent an event. */
interface WindowLike {
  webContents: { send: (channel: string, ...args: unknown[]) => void }
}

export interface IdentityStart {
  /** The app's data folder (`app.getPath('userData')`); the keys are kept under its `identity/`. */
  dataDir: string
  /** `app.getName()`: the channel the run belongs to. */
  appName: string
  env: Readonly<Record<string, string | undefined>>
  /** Electron's `safeStorage`. */
  safeStorage: SafeStorageCalls
  windows: () => readonly WindowLike[]
  /** The open workspace's folder, or null with none open. */
  workspaceFolder: () => string | null
  /** This computer's name (`computerName()` in `platform.ts`), read when the service starts. */
  computerName: () => string | null
  /** Defaults to this process's platform. */
  platform?: NodeJS.Platform
  /**
   * Settles when the app is ready (`app.whenReady()`). `safeStorage` answers "not available" until then, and the
   * app starts the channels before it, so the store is chosen after it. Absent, the service starts at once.
   */
  ready?: Promise<unknown>
  /**
   * Called once a call may have changed what this computer can sign: a key made, opened, brought back or forgotten,
   * a computer removed or joined again, and each tick or read of the page that finds the view changed, as after an
   * approval. The sharing service follows it.
   */
  changed?: () => void
}

const UNAVAILABLE: IdentityResult<never> = { ok: false, reason: 'unavailable' }
const OFF: IdentityView = { available: false }

function devicePlatform(platform: NodeJS.Platform): DevicePlatform {
  return platform === 'darwin' ? 'mac' : platform === 'win32' ? 'windows' : 'linux'
}

/**
 * A device's label: the computer's name, and outside the release channel the
 * channel's name in brackets, so two channels on one Mac read apart (4.4).
 * Held to a request's limit: the computer's name gives way, the channel stays.
 */
export function deviceLabel(computer: string, appName: string): string {
  if (appName === RELEASE_NAME) return Array.from(computer).slice(0, LABEL_LIMIT).join('')
  const suffix = ` (${appName})`
  const room = Math.max(0, LABEL_LIMIT - Array.from(suffix).length)
  return `${Array.from(computer).slice(0, room).join('')}${suffix}`
}

/** What is running while identity is on. */
interface Running {
  service: Promise<IdentityService | null>
  timer: NodeJS.Timeout | null
  stopped: boolean
}

let running: Running | null = null

/** Logs that a channel failed, by its name and the error's name alone: a message could hold what was typed. */
function logFailure(channel: string, error: unknown): void {
  console.error(`[identity] ${channel} failed (${error instanceof Error ? error.name : 'unknown'})`)
}

/**
 * Registers `channel`: `job` through the running service, `fallback` when
 * identity is off, stopped or could not start, and when `job` fails.
 */
function route<T>(channel: string, fallback: T, job: (service: IdentityService, args: unknown[]) => Promise<T>): void {
  handleFromApp(channel, async (_event, ...args: unknown[]) => {
    const current = running
    if (current === null) return fallback
    try {
      const service = await current.service
      return service === null ? fallback : await job(service, args)
    } catch (error) {
      // why: the error's name is logged and its message is not, since it could hold what was typed (D23).
      logFailure(channel, error)
      return fallback
    }
  })
}

const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : [])
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** The channels. With nothing running (identity off, or stopped) each answers its fixed answer. */
function register(changed: () => void): void {
  /** A channel whose success can change what this computer signs as: `changed` follows it. */
  const acting = <T extends { ok: boolean }>(channel: string, job: (service: IdentityService, args: unknown[]) => Promise<T>): void => {
    route<T | IdentityResult<never>>(channel, UNAVAILABLE, async (s, args) => {
      const done = await job(s, args)
      if (done.ok) changed()
      return done
    })
  }
  // The page asks right after each of its calls, an approval among them, so what it finds first is told here.
  route<IdentityView>('identity:state', OFF, (s) => s.state(changed))
  acting('identity:unlock', (s, [passphrase]) => s.unlock(String(passphrase)))
  acting('identity:create', (s, [passphrase]) => s.create(textOrNull(passphrase)))
  route<IdentityResult<{ words: string[] }>>('identity:sheet', UNAVAILABLE, (s) => s.sheet())
  route<IdentityResult<{ ask: number[] }>>('identity:challenge', UNAVAILABLE, (s) => s.challenge())
  acting('identity:confirm-sheet', (s, [answers]) => s.confirmSheet(listOf(answers)))
  acting('identity:recover', (s, [text, passphrase, other]) => s.recover(String(text), textOrNull(passphrase), other === true))
  route<IdentityResult>('identity:ask', UNAVAILABLE, (s) => s.ask())
  route<IdentityResult>('identity:cancel-ask', UNAVAILABLE, (s) => s.cancelAsk())
  route<IdentityResult<{ name: string }>>('identity:approve', UNAVAILABLE, (s, [words]) => s.approve(listOf(words)))
  acting('identity:remove', (s, [device]) => s.remove(String(device)))
  acting('identity:rejoin', (s) => s.rejoin())
  acting('identity:forget-key', (s) => s.forgetKey())
  acting('identity:set-name', (s, [name]) => s.setName(textOrNull(name)))
}

/** Makes the service on the store `keystore.json` records, or the one a set-up would choose. Null when it can't be made. */
async function makeService(options: IdentityStart, dir: string): Promise<IdentityService | null> {
  const platform = options.platform ?? process.platform
  try {
    await options.ready
    const recorded = readKeystore(dir)
    const store = await chooseStore({ recorded: recorded === UNREADABLE ? null : recorded, safeStorage: options.safeStorage, platform, env: options.env })
    return new IdentityService({
      dir,
      store,
      carrier: () => {
        const folder = options.workspaceFolder()
        return folder === null ? null : folderCarrier(folder)
      },
      clock: now,
      deviceName: deviceLabel(options.computerName() ?? 'This computer', options.appName),
      platform: devicePlatform(platform),
    })
  } catch (error) {
    // why: no service means identity answers as if it were off; the error's name is logged and its message is not.
    logFailure('the start', error)
    return null
  }
}

/**
 * Calls `tick()` every `IDENTITY_TICK_MS`, one at a time, and tells the
 * windows when the view changed. The efficiency audit counts its work as the
 * tick `identity-tick` (`AUDIT_TICKS`), which follows the clock.
 */
function startTimer(current: Running, service: IdentityService, windows: IdentityStart['windows'], changed: () => void): NodeJS.Timeout {
  let ticking = false
  const timer = setInterval(() => {
    if (ticking || current.stopped) return
    ticking = true
    auditScope('identity-tick', () => service.tick())
      .then((moved) => {
        if (!moved || current.stopped) return
        for (const win of windows()) win.webContents.send(IDENTITY_CHANGED_CHANNEL)
        changed()
      })
      .catch((error: unknown) => {
        // why: a failed tick is tried again at the next; the error's name is logged and its message is not.
        logFailure('the tick', error)
      })
      .finally(() => {
        ticking = false
      })
  }, IDENTITY_TICK_MS)
  // why: a timer left running must never keep the process from quitting.
  timer.unref()
  return timer
}

/**
 * Registers the identity channels. With the gate off they answer the fixed
 * answers and nothing else is made. With it on the service is made on the key
 * store the app's data records (or the one a set-up would choose), and a timer
 * ticks it every 5 seconds until `stopIdentity`.
 */
export function startIdentity(options: IdentityStart): void {
  const on = identityOn(options.appName, options.env)
  const changed = options.changed ?? (() => undefined)
  if (on) {
    const current: Running = { service: Promise.resolve(null), timer: null, stopped: false }
    running = current
    current.service = makeService(options, join(options.dataDir, 'identity')).then((service) => {
      if (service === null) return null
      if (current.stopped) {
        service.stop()
        return null
      }
      current.timer = startTimer(current, service, options.windows, changed)
      return service
    })
  }
  register(changed)
}

/**
 * This computer as it signs, for the sharing service (docs/plans/shared-node.md,
 * step 6): null with identity off or stopped, with no identity, on a removed
 * computer and with a locked key store. What it answers holds no seed.
 */
export async function identityActor(): Promise<Actor | null> {
  const current = running
  if (current === null) return null
  try {
    const service = await current.service
    return service === null ? null : await service.actor()
  } catch (error) {
    // why: with no actor the sharing service answers as it does with no identity; the error's name is logged and its message is not.
    logFailure('the actor', error)
    return null
  }
}

/** The running service, once it is made: null with identity off, stopped or not made. Publishing uses it. */
export function identityService(): Promise<IdentityService | null> {
  return running?.service ?? Promise.resolve(null)
}

/** Stops the timer and the service. Every later call answers as if identity were off. */
export function stopIdentity(): void {
  const current = running
  running = null
  if (current === null) return
  current.stopped = true
  if (current.timer !== null) clearInterval(current.timer)
  void current.service.then((service) => {
    service?.stop()
  })
}
