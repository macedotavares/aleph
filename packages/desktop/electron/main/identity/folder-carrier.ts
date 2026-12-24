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
// a link or a folder in a file's place is never read. Reads go through
// `readText`, as the folder's other copies' do, so a file a sync service keeps
// online only is asked for and reads as absent until it is back.
//
// What a hostile folder can cost is bounded twice. A file's verdict (the
// document it held, or none) is kept by its path with the stat it was read at,
// so a file read once costs a stat until it changes. And a carrier is one pass
// over the folder, with a budget: it examines at most `NAME_BUDGET` names, a
// name listed or a path looked up, and reads at most `READ_BUDGET` files it
// has no verdict for at their stat. Past either, a listing stops and a read
// answers nothing, and `complete()` says so. Files planted to use the budget
// up cost a stat each at the next pass, so the reads move on through the folder.
// The few documents a computer needs by name (its own record, a known device's
// removal and holder statement) are looked up by their path, so no number of
// planted names can hide them; a listing is left for what can't be named
// beforehand (requests, and a person's records), and its limit of
// `DOCUMENT_LIMIT` counts documents that verified, never names.
//
// A file is written once, with the `wx` flag, and a valid one is never
// rewritten, so two computers never fight over a file and a sync service has
// nothing to merge. A file that fails its check is no document, though: a
// writer that holds a valid document for its path writes over it, staged and
// renamed, so a file planted at a record's path can't keep the record out.
// Nothing is written where a file is away (kept online only). The folder
// holds public material alone.

import { lstatSync, mkdirSync, opendirSync, renameSync, rmSync, writeFileSync, type Dirent, type Stats } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DeviceHolder, DeviceRecord, DeviceRemoval, DeviceRequest, PublicKeyHex, Statement } from '@aleph/shared'
import { readText } from '../workspace-files.js'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { aliveAt, holderOf, recordOf, removalOf, requestOf, type FoundRequest } from './documents.js'

/** The largest file a reader opens, in bytes (a record is about 600). */
export const FILE_LIMIT = 4096
/** The most names one pass examines: each name a listing gives, and each path looked up. */
export const NAME_BUDGET = 4096
/** The most files one pass reads that it has no verdict for at their present stat. */
export const READ_BUDGET = 64
/** The most documents one listing gives, counting only those that verified. */
export const DOCUMENT_LIMIT = 200
/** The most verdicts kept; past it they are dropped together and found again by reading. */
const VERDICT_LIMIT = 8192

const IDENTITY = 'identity'
const REQUESTS = 'requests'
const KEY = /^[0-9a-f]{64}$/
/** A document's file, or iCloud's placeholder of one kept online only (`.<name>.icloud`). */
const DOCUMENT_NAME = /^\.?([0-9a-f]{64})\.json(?:\.icloud)?$/

/** Whether a value is a key as the folder's names write one. The type comes first: a regular expression's test prints a list as text. */
const isKey = (value: unknown): value is PublicKeyHex => typeof value === 'string' && KEY.test(value)

/** What a write did: wrote the file, found a valid one already there, or failed (logged). */
type WriteOutcome = 'written' | 'exists' | 'failed'

/** One pass over the synced-folder files of one workspace folder. */
export interface FolderCarrier {
  readonly folder: string
  /** The folders whose names are keys, in the order the folder lists them. */
  persons(): PublicKeyHex[]
  /** The records of `device` that verify, looked up by their path under each person folder: what a waiting computer reads. */
  recordsOf(device: PublicKeyHex): DeviceRecord[]
  /** The requests that verify, at most `DOCUMENT_LIMIT`, each with whether it is alive at `at` (ms). */
  requests(at: number): FoundRequest[]
  /** The records under `person` that verify, at most `DOCUMENT_LIMIT`. */
  records(person: PublicKeyHex): DeviceRecord[]
  /** The request of `device` when it verifies, with whether it is alive at `at` (ms). */
  request(device: PublicKeyHex, at: number): FoundRequest | null
  /** The record of `device` under `person` when it verifies. */
  record(person: PublicKeyHex, device: PublicKeyHex): DeviceRecord | null
  /** The removal of `device` under `person` when it verifies. */
  removal(person: PublicKeyHex, device: PublicKeyHex): DeviceRemoval | null
  /** The holder statement of `device` under `person` when it verifies. */
  holder(person: PublicKeyHex, device: PublicKeyHex): DeviceHolder | null
  /** Whether this pass has read all it was asked to, with no budget spent. */
  complete(): boolean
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

/** The check of the document at a path: which one is fixed by the folder it is in, so one verdict serves every reader and writer of the path. */
type Check<T> = (found: unknown) => T | null

/** What a pass may still spend. */
interface Budget {
  names: number
  reads: number
  spent: boolean
}

/** Takes one from `what` in the budget, or answers false, and marks it spent, when none is left. */
function spend(budget: Budget, what: 'names' | 'reads'): boolean {
  if (budget[what] <= 0) {
    budget.spent = true
    return false
  }
  budget[what] -= 1
  return true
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

/**
 * The verdict of each file read, by path: the document it held (null for
 * none) and the stat it was read at (inode, size and time). A file is read
 * again only once its stat changes, and a rename gives it a new inode.
 */
const verdicts = new Map<string, { stamp: string; document: unknown }>()
const stampOf = (stat: Stats): string => `${stat.ino}:${stat.size}:${stat.mtimeMs}`

function remember(path: string, stat: Stats, document: unknown): void {
  if (verdicts.size >= VERDICT_LIMIT) verdicts.clear()
  verdicts.set(path, { stamp: stampOf(stat), document })
}

/** The JSON of the file `name` under `.aleph/`, or undefined when it is absent, away, too large or not JSON. */
function parsedText(folder: string, name: string): unknown {
  const found = readText(folder, name)
  if (found.kind !== 'text' || Buffer.byteLength(found.text) > FILE_LIMIT) return undefined
  try {
    return JSON.parse(found.text) as unknown
  } catch {
    // why: a file that is not JSON is ignored, and the parser's message, which quotes it, with it.
    return undefined
  }
}

/**
 * The document at `name` under `.aleph/` that passes `check`, or null. A file
 * with a verdict at its present stat costs that stat. A link, a folder or a
 * file too large is no document, and is never opened. An absent file is still
 * read through `readText`, which asks for one kept online only.
 */
function checkedAt<T>(folder: string, name: string, check: Check<T>, budget: Budget | null): T | null {
  const path = join(folder, SETTINGS_DIR, name)
  const stat = statOf(path)
  if (stat !== null) {
    const known = verdicts.get(path)
    if (known?.stamp === stampOf(stat)) return known.document as T | null
    if (!stat.isFile() || stat.size > FILE_LIMIT) {
      remember(path, stat, null)
      return null
    }
  }
  if (budget !== null && stat !== null && !spend(budget, 'reads')) return null
  const document = check(parsedText(folder, name))
  // The stat taken before the read: a file changed during the read has another one at the next pass, and is read again.
  if (stat !== null) remember(path, stat, document)
  return document
}

/** The entries of `dir`, as many as the budget allows. A folder that won't list holds none. */
function entriesIn(dir: string, budget: Budget): Dirent[] {
  const entries: Dirent[] = []
  let handle
  try {
    handle = opendirSync(dir)
  } catch {
    // why: a missing or unreadable folder holds no documents, and the next pass lists it again.
    return entries
  }
  try {
    // Read one at a time, so a folder of a million names costs no more than the budget.
    for (let entry = handle.readSync(); entry !== null; entry = handle.readSync()) {
      if (!spend(budget, 'names')) break
      entries.push(entry)
    }
  } catch {
    // why: a folder that fails part-way holds what was listed before, and the next pass lists it again.
  } finally {
    handle.closeSync()
  }
  return entries
}

/** The documents under the folder `dir` (relative to `.aleph/`) that pass `check` for their name's key, at most `DOCUMENT_LIMIT`. */
function documentsIn<T>(folder: string, dir: string, check: (key: PublicKeyHex) => Check<T>, budget: Budget): T[] {
  const found: T[] = []
  const seen = new Set<PublicKeyHex>()
  for (const entry of entriesIn(join(folder, SETTINGS_DIR, dir), budget)) {
    const key = DOCUMENT_NAME.exec(entry.name)?.[1]
    if (key === undefined || seen.has(key)) continue
    seen.add(key)
    const document = checkedAt(folder, join(dir, `${key}.json`), check(key), budget)
    if (document !== null) found.push(document)
    if (found.length === DOCUMENT_LIMIT) break
  }
  return found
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
 * Makes sure the file `name` under `.aleph/` holds a valid document: writes
 * `value` where there is no file, leaves a file that passes `check`, and
 * writes over one that doesn't. A writer writes only what this computer
 * knows, so its reads are not counted against a pass's budget.
 */
function writeChecked<T>(folder: string, name: string, value: T, check: Check<T>): WriteOutcome {
  const path = join(folder, SETTINGS_DIR, name)
  if (statOf(path) === null) return create(folder, name, path, value)
  return checkedAt(folder, name, check, null) === null ? replace(path, value) : 'exists'
}

const checkRequest =
  (device: PublicKeyHex): Check<DeviceRequest> =>
  (found) =>
    requestOf(found, device)
const checkIn =
  <T>(of: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => T | null, person: PublicKeyHex) =>
  (device: PublicKeyHex): Check<T> =>
  (found) =>
    of(found, person, device)

/** Writes a statement of the person's under `<person>/<folder>/<device>.json`, held by `of`. */
function writeStatement<T extends Statement<string> | DeviceRecord>(
  folder: string,
  where: Folder,
  statement: Statement<string>,
  of: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => T | null,
  value: T,
): WriteOutcome {
  const { issuer, subject } = statement
  // A key that is not hex would make a path outside the folder. What is written was checked before, and this holds it anyway.
  if (!isKey(issuer) || !isKey(subject)) return 'failed'
  return writeChecked(folder, personPath(issuer, where, subject), value, checkIn(of, issuer)(subject))
}

const found = (request: DeviceRequest | null, at: number): FoundRequest | null => (request === null ? null : { request, alive: aliveAt(request, at) })

/** One pass over the workspace folder `folder`, with a budget of its own. */
export function folderCarrier(folder: string): FolderCarrier {
  const root = join(folder, SETTINGS_DIR, IDENTITY)
  const budget: Budget = { names: NAME_BUDGET, reads: READ_BUDGET, spent: false }
  /** The document at a path looked up by name: one name of the budget. */
  const lookUp = <T>(name: string, check: Check<T>): T | null => (spend(budget, 'names') ? checkedAt(folder, name, check, budget) : null)
  const at = <T>(
    person: PublicKeyHex,
    where: Folder,
    device: PublicKeyHex,
    of: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => T | null,
  ): T | null => (isKey(person) && isKey(device) ? lookUp(personPath(person, where, device), checkIn(of, person)(device)) : null)
  const persons = (): PublicKeyHex[] =>
    entriesIn(root, budget)
      .filter((entry) => entry.isDirectory() && isKey(entry.name))
      .map((entry) => entry.name)
  return {
    folder,
    persons,
    recordsOf: (device) => {
      if (!isKey(device)) return []
      const records: DeviceRecord[] = []
      for (const person of persons()) {
        const record = at(person, 'devices', device, recordOf)
        if (record !== null) records.push(record)
      }
      return records
    },
    requests: (time) => documentsIn(folder, join(IDENTITY, REQUESTS), checkRequest, budget).flatMap((request) => found(request, time) ?? []),
    records: (person) => (isKey(person) ? documentsIn(folder, join(IDENTITY, person, 'devices'), checkIn(recordOf, person), budget) : []),
    request: (device, time) => (isKey(device) ? found(lookUp(requestPath(device), checkRequest(device)), time) : null),
    record: (person, device) => at(person, 'devices', device, recordOf),
    removal: (person, device) => at(person, 'removals', device, removalOf),
    holder: (person, device) => at(person, 'holders', device, holderOf),
    complete: () => !budget.spent,
    writeRequest: (request) => {
      const { device } = request
      return isKey(device) ? writeChecked(folder, requestPath(device), request, checkRequest(device)) : 'failed'
    },
    writeRecord: (record) => writeStatement(folder, 'devices', record.statement, recordOf, record),
    writeRemoval: (removal) => writeStatement(folder, 'removals', removal, removalOf, removal),
    writeHolder: (holder) => writeStatement(folder, 'holders', holder, holderOf, holder),
    deleteRequest: (device) => {
      if (isKey(device)) rmSync(join(folder, SETTINGS_DIR, requestPath(device)), { force: true })
    },
  }
}
