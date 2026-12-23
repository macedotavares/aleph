// What the identity tests share: a stand-in for Electron's `safeStorage`, and
// a computer of the person's (its app data, its key store and its service)
// on a folder that stands for the workspace their computers share.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { SafeStorage } from 'electron'
import type { DevicePlatform, IdentityView } from '@aleph/shared'
import { signAs, type DeviceSigned } from '@aleph/identity'
import { folderCarrier } from './folder-carrier.js'
import { passphraseStore, systemStore, type KeyStore } from './key-store.js'
import { IdentityService } from './service.js'
import { openSealed, readState } from './store.js'

// A stand-in for Electron's `safeStorage`, typed as the installed `SafeStorage`
// so its signatures can't drift from Electron's. It seals with a key of its own,
// so a second fake plays another computer whose store can't open the first's.
// The real key store is reached only in the e2e step.
type Backend = ReturnType<SafeStorage['getSelectedStorageBackend']>
export class FakeSafeStorage implements SafeStorage {
  available = true
  asyncAvailable = true
  backend: Backend = 'gnome_libsecret'
  reEncrypt = false
  plainTextCalls = 0
  readonly calls: string[] = []
  readonly #key = randomBytes(32)

  #seal(text: string): Buffer {
    if (!this.available) throw new Error('Encryption is not available.')
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.#key, nonce)
    return Buffer.concat([nonce, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()])
  }

  #open(sealed: Buffer): string {
    if (!this.available) throw new Error('Encryption is not available.')
    const decipher = createDecipheriv('aes-256-gcm', this.#key, sealed.subarray(0, 12))
    decipher.setAuthTag(sealed.subarray(sealed.length - 16))
    return Buffer.concat([decipher.update(sealed.subarray(12, sealed.length - 16)), decipher.final()]).toString('utf8')
  }

  decryptString(encrypted: Buffer): string {
    this.calls.push('decryptString')
    return this.#open(encrypted)
  }
  decryptStringAsync(encrypted: Buffer): Promise<Electron.DecryptStringAsyncReturnValue> {
    this.calls.push('decryptStringAsync')
    return Promise.resolve({ result: this.#open(encrypted), shouldReEncrypt: this.reEncrypt })
  }
  encryptString(plainText: string): Buffer {
    this.calls.push('encryptString')
    return this.#seal(plainText)
  }
  encryptStringAsync(plainText: string): Promise<Buffer> {
    this.calls.push('encryptStringAsync')
    return Promise.resolve(this.#seal(plainText))
  }
  getSelectedStorageBackend(): Backend {
    return this.backend
  }
  isAsyncEncryptionAvailable(): Promise<boolean> {
    return Promise.resolve(this.available && this.asyncAvailable)
  }
  isEncryptionAvailable(): boolean {
    return this.available
  }
  setUsePlainTextEncryption(): void {
    this.plainTextCalls += 1
  }
}

/** A computer in a test: its app data's `identity/` folder, its system store's fake, its store and its service. */
export interface TestComputer {
  dir: string
  safeStorage: FakeSafeStorage
  store: KeyStore
  service: IdentityService
}

/** What a test computer is made with. `workspace` answers the open workspace's folder, or null with none open. */
export interface ComputerOptions {
  root: string
  name: string
  workspace: () => string | null
  clock: () => number
  passphrase?: boolean
  platform?: DevicePlatform
}

/** A computer named `name` under `root`, on the system store's fake unless `passphrase` asks for a passphrase store. */
export function testComputer(options: ComputerOptions): TestComputer {
  const dir = join(options.root, options.name, 'identity')
  const safeStorage = new FakeSafeStorage()
  const store = options.passphrase === true ? passphraseStore(null) : systemStore(safeStorage, { api: 'async', platform: 'darwin' })
  return { dir, safeStorage, store, service: serviceOn(dir, store, options) }
}

/** A service on `dir` and `store`, as the app makes one at each start. */
export function serviceOn(dir: string, store: KeyStore, options: ComputerOptions): IdentityService {
  const { workspace, clock, name, platform = 'mac' } = options
  return new IdentityService({
    dir,
    store,
    carrier: () => {
      const folder = workspace()
      return folder === null ? null : folderCarrier(folder)
    },
    clock,
    deviceName: name,
    platform,
  })
}

/** The view, or a thrown error when it is not the status asked for. */
/** A view of the status `S`: an intersection, since a variant such as `'ready' | 'removed'` holds more than one status. */
type ViewIn<S extends string> = Extract<IdentityView, { available: true }> & { status: S }

export function viewIn<S extends string>(view: IdentityView, status: S): ViewIn<S> {
  if (!('status' in view) || view.status !== status) throw new Error(`the view's status is ${'status' in view ? view.status : 'off'}, not ${status}`)
  return view as ViewIn<S>
}

/** What `computer`'s device signs of `body`, with its proof, as N2's blocks will carry it. The seed is opened for this alone. */
export async function signedBy(computer: { dir: string; store: KeyStore }, purpose: string, body: unknown): Promise<DeviceSigned> {
  const state = readState(computer.dir)
  if (state === null || state === 'unreadable') throw new Error('this computer has no identity')
  const opened = await openSealed(computer.dir, 'device', computer.store)
  if (!opened.ok) throw new Error(`the device key did not open: ${opened.reason}`)
  try {
    const sig = opened.secret.use((seed) => signAs(purpose, body, seed))
    return { purpose, body, sig, signer: { device: state.device, statement: state.statement } }
  } finally {
    opened.secret.wipe()
  }
}
