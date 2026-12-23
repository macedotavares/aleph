// The open workspace's synced folder as a carrier of identity documents
// (docs/plans/n1-identity.md, D17 and section 4.3). Under `.aleph/identity/`:
//
//   requests/<device>.json             a request, deleted by its author alone
//   <person>/devices/<device>.json     a record
//   <person>/removals/<device>.json    a removal
//
// Anyone who can write to the folder can write these files, so a read hands
// back only a document that passed its check (`documents.ts`): its name agrees
// with its content and its signature verifies. A file larger than 4,096 bytes,
// a link or a folder in a file's place is never read, and a listing gives at
// most 200 names a folder and 8 person folders, so a hostile folder can't
// stall the app. Reads go through `readText`, as the folder's other copies'
// do, so a file a sync service keeps online only is asked for and reads as
// absent until it is back.
//
// Each file is written once, with the `wx` flag, and never rewritten, so a
// sync service has nothing to merge and a writer writes nothing over a file it
// read as away. The folder holds public material alone.

import { lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DeviceRecord, DeviceRemoval, DeviceRequest, PublicKeyHex } from '@aleph/shared'
import { readText } from '../workspace-files.js'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { recordOf, removalOf, requestOf, type FoundRequest } from './documents.js'

/** The largest file a reader opens, in bytes (a record is about 600). */
export const FILE_LIMIT = 4096
/** The most names a listing gives from one folder. */
export const FOLDER_LIMIT = 200
/** The most person folders a listing gives. */
export const PERSON_LIMIT = 8

const IDENTITY = 'identity'
const REQUESTS = 'requests'
const KEY = /^[0-9a-f]{64}$/
/** A document's file, or iCloud's placeholder of one kept online only (`.<name>.icloud`). */
const DOCUMENT_NAME = /^\.?([0-9a-f]{64})\.json(?:\.icloud)?$/

/** What a write did: wrote the file, found one already there, or failed (logged). */
type WriteOutcome = 'written' | 'exists' | 'failed'

/** The synced-folder files of one workspace folder. */
export interface FolderCarrier {
  readonly folder: string
  /** The person folders, at most 8. */
  persons(): PublicKeyHex[]
  /** The devices that have a request file, at most 200. */
  requestKeys(): PublicKeyHex[]
  /** The devices that have a record under `person`, at most 200. */
  recordKeys(person: PublicKeyHex): PublicKeyHex[]
  /** The devices that have a removal under `person`, at most 200. */
  removalKeys(person: PublicKeyHex): PublicKeyHex[]
  /** The request of `device` when it verifies, with whether it is alive at `at` (ms). */
  request(device: PublicKeyHex, at: number): FoundRequest | null
  /** The record of `device` under `person` when it verifies. */
  record(person: PublicKeyHex, device: PublicKeyHex): DeviceRecord | null
  /** The removal of `device` under `person` when it verifies. */
  removal(person: PublicKeyHex, device: PublicKeyHex): DeviceRemoval | null
  writeRequest(request: DeviceRequest): WriteOutcome
  /** Writes a record under the person who issued its statement. */
  writeRecord(record: DeviceRecord): WriteOutcome
  writeRemoval(removal: DeviceRemoval): WriteOutcome
  /** Deletes this computer's own request. No computer deletes another's. */
  deleteRequest(device: PublicKeyHex): void
}

const requestPath = (device: PublicKeyHex): string => join(IDENTITY, REQUESTS, `${device}.json`)
const recordPath = (person: PublicKeyHex, device: PublicKeyHex): string => join(IDENTITY, person, 'devices', `${device}.json`)
const removalPath = (person: PublicKeyHex, device: PublicKeyHex): string => join(IDENTITY, person, 'removals', `${device}.json`)

/** The keys named by the document files in `dir`, at most `FOLDER_LIMIT`. A folder that won't list holds none. */
function keysIn(dir: string): PublicKeyHex[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    // why: a missing or unreadable folder holds no documents, and the next tick lists it again.
    return []
  }
  const keys = new Set<PublicKeyHex>()
  for (const name of names) {
    const key = DOCUMENT_NAME.exec(name)?.[1]
    if (key !== undefined) keys.add(key)
    if (keys.size === FOLDER_LIMIT) break
  }
  return [...keys]
}

/** Whether the file at `path` may be read: absent (`readText` then says whether it is away), or a plain file within the limit. */
function readable(path: string): boolean {
  try {
    const stat = lstatSync(path)
    return stat.isFile() && stat.size <= FILE_LIMIT
  } catch {
    // why: an absent file is read through readText, which asks for one kept online only.
    return true
  }
}

/** The JSON of the file `name` under `.aleph/`, or undefined when it is absent, away, too large or not JSON. */
function readDocument(folder: string, name: string): unknown {
  if (!readable(join(folder, SETTINGS_DIR, name))) return undefined
  const found = readText(folder, name)
  if (found.kind !== 'text' || Buffer.byteLength(found.text) > FILE_LIMIT) return undefined
  try {
    return JSON.parse(found.text) as unknown
  } catch {
    // why: a file that is not JSON is ignored, and the parser's message, which quotes it, with it.
    return undefined
  }
}

/** Writes `value` as the file `name` under `.aleph/` when no file is there. */
function writeOnce(folder: string, name: string, value: unknown): WriteOutcome {
  const path = join(folder, SETTINGS_DIR, name)
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' })
    return 'written'
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST') return 'exists'
    // why: the next tick writes what the folder lacks; the code alone is logged, since the document is public but its path names a person.
    console.warn(`[identity] a file in the workspace's identity folder could not be written (${code ?? 'unknown'})`)
    return 'failed'
  }
}

/** The person folders under `root`, at most `PERSON_LIMIT`. */
function personsIn(root: string): PublicKeyHex[] {
  try {
    const persons: PublicKeyHex[] = []
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && KEY.test(entry.name)) persons.push(entry.name)
      if (persons.length === PERSON_LIMIT) break
    }
    return persons
  } catch {
    // why: no identity folder yet holds no person.
    return []
  }
}

/** The carrier of the workspace folder `folder`. */
export function folderCarrier(folder: string): FolderCarrier {
  const root = join(folder, SETTINGS_DIR, IDENTITY)
  return {
    folder,
    persons: () => personsIn(root),
    requestKeys: () => keysIn(join(root, REQUESTS)),
    recordKeys: (person) => (KEY.test(person) ? keysIn(join(root, person, 'devices')) : []),
    removalKeys: (person) => (KEY.test(person) ? keysIn(join(root, person, 'removals')) : []),
    request: (device, at) => (KEY.test(device) ? requestOf(readDocument(folder, requestPath(device)), device, at) : null),
    record: (person, device) => (KEY.test(person) && KEY.test(device) ? recordOf(readDocument(folder, recordPath(person, device)), person, device) : null),
    removal: (person, device) => (KEY.test(person) && KEY.test(device) ? removalOf(readDocument(folder, removalPath(person, device)), person, device) : null),
    // A key that is not hex would make a path outside the folder. What is written was checked before, and this holds it anyway.
    writeRequest: (request) => (KEY.test(request.device) ? writeOnce(folder, requestPath(request.device), request) : 'failed'),
    writeRecord: (record) => {
      const { issuer, subject } = record.statement
      return KEY.test(issuer) && KEY.test(subject) ? writeOnce(folder, recordPath(issuer, subject), record) : 'failed'
    },
    writeRemoval: (removal) =>
      KEY.test(removal.issuer) && KEY.test(removal.subject) ? writeOnce(folder, removalPath(removal.issuer, removal.subject), removal) : 'failed',
    deleteRequest: (device) => {
      if (KEY.test(device)) rmSync(join(folder, SETTINGS_DIR, requestPath(device)), { force: true })
    },
  }
}
