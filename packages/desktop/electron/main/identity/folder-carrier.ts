// The open workspace's synced folder as a carrier of identity documents
// (docs/plans/n1-identity.md, D17 and section 4.3). Under `.aleph/identity/`:
//
//   requests/<device>.json             a request, deleted by its author alone
//   <person>/devices/<device>.json     a record
//   <person>/removals/<device>.json    a removal
//   <person>/holders/<device>.json     a holder statement: that device holds the person's key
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
// A file is written once, with the `wx` flag, and a valid one is never
// rewritten, so two computers never fight over a file and a sync service has
// nothing to merge. A file that fails its check is no document, though: a
// writer that holds a valid document for its path writes over it, staged and
// renamed, so a file planted at a record's path can't keep the record out.
// Nothing is written where a file is away (kept online only). The folder
// holds public material alone.

import { lstatSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, type Stats } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DeviceHolder, DeviceRecord, DeviceRemoval, DeviceRequest, PublicKeyHex, Statement } from '@aleph/shared'
import { readText } from '../workspace-files.js'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { holderOf, recordOf, removalOf, requestOf, type FoundRequest } from './documents.js'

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

/** What a write did: wrote the file, found a valid one already there, or failed (logged). */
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
  /** The devices that have a holder statement under `person`, at most 200. */
  holderKeys(person: PublicKeyHex): PublicKeyHex[]
  /** The request of `device` when it verifies, with whether it is alive at `at` (ms). */
  request(device: PublicKeyHex, at: number): FoundRequest | null
  /** The record of `device` under `person` when it verifies. */
  record(person: PublicKeyHex, device: PublicKeyHex): DeviceRecord | null
  /** The removal of `device` under `person` when it verifies. */
  removal(person: PublicKeyHex, device: PublicKeyHex): DeviceRemoval | null
  /** The holder statement of `device` under `person` when it verifies. */
  holder(person: PublicKeyHex, device: PublicKeyHex): DeviceHolder | null
  writeRequest(request: DeviceRequest): WriteOutcome
  /** Writes a record under the person who issued its statement. */
  writeRecord(record: DeviceRecord): WriteOutcome
  writeRemoval(removal: DeviceRemoval): WriteOutcome
  writeHolder(holder: DeviceHolder): WriteOutcome
  /** Deletes this computer's own request. No computer deletes another's. */
  deleteRequest(device: PublicKeyHex): void
}

type Folder = 'devices' | 'removals' | 'holders'

const requestPath = (device: PublicKeyHex): string => join(IDENTITY, REQUESTS, `${device}.json`)
const personPath = (person: PublicKeyHex, folder: Folder, device: PublicKeyHex): string => join(IDENTITY, person, folder, `${device}.json`)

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

/** The file's own stat (a link's, never its target's), or null when there is none. */
function statOf(path: string): Stats | null {
  try {
    return lstatSync(path)
  } catch {
    // why: an absent file has no stat; one whose stat fails reads as absent, and its read then reports the rest.
    return null
  }
}

/** The JSON of the file `name` under `.aleph/`, or undefined when it is absent, away, not a plain file, too large or not JSON. */
function readDocument(folder: string, name: string): unknown {
  const stat = statOf(join(folder, SETTINGS_DIR, name))
  // An absent file is still read through readText, which asks for one kept online only.
  if (stat !== null && (!stat.isFile() || stat.size > FILE_LIMIT)) return undefined
  const found = readText(folder, name)
  if (found.kind !== 'text' || Buffer.byteLength(found.text) > FILE_LIMIT) return undefined
  try {
    return JSON.parse(found.text) as unknown
  } catch {
    // why: a file that is not JSON is ignored, and the parser's message, which quotes it, with it.
    return undefined
  }
}

const textOf = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

function failed(error: unknown): WriteOutcome {
  // why: the next tick writes again; the code alone is logged, since the document is public but its path names a person.
  console.warn(`[identity] a file in the workspace's identity folder could not be written (${(error as NodeJS.ErrnoException).code ?? 'unknown'})`)
  return 'failed'
}

/** Writes a new file with the `wx` flag, unless one is there or away. */
function create(folder: string, name: string, path: string, value: unknown): WriteOutcome {
  // A file kept online only is away, not absent: nothing is written over it.
  if (readText(folder, name).kind === 'away') return 'exists'
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, textOf(value), { flag: 'wx' })
    return 'written'
  } catch (error) {
    // why: a file made since the stat is another computer's write, and the next tick checks it; any other failure is logged by its code.
    return (error as NodeJS.ErrnoException).code === 'EEXIST' ? 'exists' : failed(error)
  }
}

/** Writes over a file that holds no valid document, through a staged file renamed into place. */
function replace(path: string, value: unknown): WriteOutcome {
  const staged = `${path}.${process.pid}.writing`
  try {
    writeFileSync(staged, textOf(value))
    renameSync(staged, path)
    return 'written'
  } catch (error) {
    // why: the staged file goes, the failure is logged by its code, and the next tick writes again.
    rmSync(staged, { force: true })
    return failed(error)
  }
}

/**
 * The files found to hold a valid document, by path, with the stat they were
 * read at (inode, size and time): a valid file is read once, and read again
 * only once it changes. A rename gives a file a new inode.
 */
const checked = new Map<string, string>()
const stampOf = (stat: Stats): string => `${stat.ino}:${stat.size}:${stat.mtimeMs}`

/**
 * Makes sure the file `name` under `.aleph/` holds a valid document: writes
 * `value` where there is no file, leaves a file that passes `holds`, and
 * writes over one that doesn't.
 */
function writeChecked(folder: string, name: string, value: unknown, holds: (found: unknown) => boolean): WriteOutcome {
  const path = join(folder, SETTINGS_DIR, name)
  const stat = statOf(path)
  if (stat === null) return create(folder, name, path, value)
  if (checked.get(path) === stampOf(stat)) return 'exists'
  if (holds(readDocument(folder, name))) {
    checked.set(path, stampOf(stat))
    return 'exists'
  }
  return replace(path, value)
}

/** Writes a statement of the person's under `<person>/<folder>/<device>.json`, held by `check`. */
function writeStatement(
  folder: string,
  where: Folder,
  statement: Statement<string>,
  check: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => unknown,
  value: unknown = statement,
): WriteOutcome {
  const { issuer, subject } = statement
  // A key that is not hex would make a path outside the folder. What is written was checked before, and this holds it anyway.
  if (!KEY.test(issuer) || !KEY.test(subject)) return 'failed'
  return writeChecked(folder, personPath(issuer, where, subject), value, (found) => check(found, issuer, subject) !== null)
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
  const keys = (person: PublicKeyHex, where: Folder): PublicKeyHex[] => (KEY.test(person) ? keysIn(join(root, person, where)) : [])
  const read = <T>(
    person: PublicKeyHex,
    where: Folder,
    device: PublicKeyHex,
    check: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => T | null,
  ): T | null => (KEY.test(person) && KEY.test(device) ? check(readDocument(folder, personPath(person, where, device)), person, device) : null)
  return {
    folder,
    persons: () => personsIn(root),
    requestKeys: () => keysIn(join(root, REQUESTS)),
    recordKeys: (person) => keys(person, 'devices'),
    removalKeys: (person) => keys(person, 'removals'),
    holderKeys: (person) => keys(person, 'holders'),
    request: (device, at) => (KEY.test(device) ? requestOf(readDocument(folder, requestPath(device)), device, at) : null),
    record: (person, device) => read(person, 'devices', device, recordOf),
    removal: (person, device) => read(person, 'removals', device, removalOf),
    holder: (person, device) => read(person, 'holders', device, holderOf),
    writeRequest: (request) => {
      const { device } = request
      // Checked at time 0, a request's liveness is beside the point: only its shape, name and signature are.
      return KEY.test(device) ? writeChecked(folder, requestPath(device), request, (found) => requestOf(found, device, 0) !== null) : 'failed'
    },
    writeRecord: (record) => writeStatement(folder, 'devices', record.statement, recordOf, record),
    writeRemoval: (removal) => writeStatement(folder, 'removals', removal, removalOf),
    writeHolder: (holder) => writeStatement(folder, 'holders', holder, holderOf),
    deleteRequest: (device) => {
      if (KEY.test(device)) rmSync(join(folder, SETTINGS_DIR, requestPath(device)), { force: true })
    },
  }
}
