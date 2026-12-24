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
// with its content and its signature verifies. Every file is opened, read and
// written through `folder-file.ts`, which never follows a link, never waits on
// a file and never reads past 4,096 bytes, and whose writes stay inside the
// folder. A file a sync service keeps online only is asked for, at most once a
// minute, and reads as absent until it is back.
//
// What a hostile folder can cost is bounded twice. A file's verdict (the
// document it held, or none) is kept by its path with the stat it was read at,
// so a file read once costs a stat until it changes. And a carrier is one pass
// over the folder, with a budget: it examines at most `NAME_BUDGET` names, a
// name listed or a path looked up, reads at most `READ_BUDGET` files it has no
// verdict for at their stat, and asks the system or the sync service about at
// most `ASK_BUDGET` listed files. Past any, a listing stops and a read answers
// nothing, and `complete()` says so. Files planted to use the budget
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
// writer that holds a valid document for its path writes over it, through a
// staged file renamed into place, so a file planted at a record's path can't
// keep the record out.
// Nothing is written where a file is away (kept online only). The folder
// holds public material alone.

import { opendirSync, rmSync, type Dirent } from 'node:fs'
import { join } from 'node:path'
import {
  CLOUD_ONLY_CODE,
  now,
  ONLINE_ONLY_CODE,
  type DeviceHolder,
  type DeviceRecord,
  type DeviceRemoval,
  type DeviceRequest,
  type PublicKeyHex,
  type Statement,
} from '@aleph/shared'
import { isOnlineOnly } from '../platform.js'
import { fetchKeptOnline } from '../workspace-folder.js'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { aliveAt, holderOf, recordOf, removalOf, requestOf, type FoundRequest } from './documents.js'
import { fileAt, readFileAt, writeNew, writeOver } from './folder-file.js'

/** The most names one pass examines: each name a listing gives, and each path looked up. */
export const NAME_BUDGET = 4096
/** The most files one pass reads that it has no verdict for at their present stat. */
export const READ_BUDGET = 64
/** The most asks one pass makes about listed files: whether a file is kept online only, and asking for one that is. */
export const ASK_BUDGET = 8
/** How often a file kept online only is asked for again: once a minute at most. */
const ASK_AGAIN_MS = 60_000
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

/** A document's path under the identity folder. */
const requestPath = (device: PublicKeyHex): string => join(REQUESTS, `${device}.json`)
const personPath = (person: PublicKeyHex, folder: Folder, device: PublicKeyHex): string => join(person, folder, `${device}.json`)

/** The check of the document at a path: which one is fixed by the folder it is in, so one verdict serves every reader and writer of the path. */
type Check<T> = (found: unknown) => T | null

/** What a pass may still spend. */
interface Budget {
  names: number
  reads: number
  asks: number
  spent: boolean
}

/** Takes one from `what` in the budget, or answers false, and marks it spent, when none is left. */
function spend(budget: Budget, what: 'names' | 'reads' | 'asks'): boolean {
  if (budget[what] <= 0) {
    budget.spent = true
    return false
  }
  budget[what] -= 1
  return true
}

/** Spends one of `what`, or answers true when there is no budget: a lookup by path and a writer spend nothing. */
const allowed = (budget: Budget | null, what: 'reads' | 'asks'): boolean => budget === null || spend(budget, what)

/**
 * What the carrier knows of each path, by path, at the stamp it was judged
 * at (inode, size and time): the document it held (null for none), and when
 * the file is kept online only, its code (`away`) and when it was last asked
 * for (`askedAt`, in the app's clock). A path is judged again only once its
 * stamp changes, and a rename gives it a new inode.
 */
interface Verdict {
  stamp: string
  document: unknown
  away: string | null
  askedAt: number
}
const verdicts = new Map<string, Verdict>()

function remember(path: string, verdict: Verdict): void {
  if (verdicts.size >= VERDICT_LIMIT) verdicts.clear()
  verdicts.set(path, verdict)
}

/** The files asked for in this turn, by path with their code, sent together once it ends. No path is logged. */
const asking = new Map<string, string>()

function askFor(path: string, code: string): void {
  if (asking.size === 0) {
    queueMicrotask(() => {
      const files = new Map(asking)
      asking.clear()
      fetchKeptOnline(files)
    })
  }
  asking.set(path, code)
}

/** The JSON of `text`, or undefined when it is not JSON. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    // why: a file that is not JSON is ignored, and the parser's message, which quotes it, with it.
    return undefined
  }
}

/** What a path held: a document that passed its check, none, a file kept online only, or nothing yet because the pass's budget ran out. */
type Examined<T> = { is: 'document'; document: T } | { is: 'none' } | { is: 'away' } | { is: 'later' }

const answer = <T>(document: unknown): Examined<T> => (document === null ? { is: 'none' } : { is: 'document', document: document as T })

/** A path kept online only (`code`): asked for when it was not within the minute, which spends one ask. */
function away<T>(path: string, stamp: string, code: string, known: Verdict | undefined, budget: Budget | null): Examined<T> {
  const askedAt = known?.stamp === stamp ? known.askedAt : -Infinity
  const time = now()
  if (time - askedAt < ASK_AGAIN_MS) return { is: 'away' }
  if (!allowed(budget, 'asks')) return { is: 'later' }
  askFor(path, code)
  remember(path, { stamp, document: null, away: code, askedAt: time })
  return { is: 'away' }
}

/**
 * What the file at `path` holds that passes `check` (docs/plans/n1-review2-fixes.md,
 * section 4.1). `budget` is null for a lookup by path and for a writer, which
 * spend nothing.
 *
 * 1. Nothing at the path is none. A link, a folder, a FIFO, a device or a file
 *    over the limit is remembered as no document, and never opened.
 * 2. A file with a verdict at its stamp, not away, answers from it, unread.
 * 3. iCloud's placeholder, or a file judged away at its stamp, is away. A file
 *    whose size takes no blocks, with no verdict at its stamp, spends an ask
 *    on the system's flag, and is away when the flag says so.
 * 4. A path away and not asked for within the minute spends an ask and is
 *    asked for.
 * 5. Any other file spends a read and is read, parsed and checked, and the
 *    verdict is remembered under the stamp of the file that was read.
 */
function examine<T>(path: string, check: Check<T>, budget: Budget | null): Examined<T> {
  const at = fileAt(path)
  if (at.kind === 'missing') return { is: 'none' }
  const known = verdicts.get(path)
  if (at.kind === 'other') {
    remember(path, { stamp: at.stamp, document: null, away: null, askedAt: 0 })
    return { is: 'none' }
  }
  if (at.kind === 'placeholder') return away(path, at.stamp, CLOUD_ONLY_CODE, known, budget)
  if (known?.stamp === at.stamp) return known.away === null ? answer(known.document) : away(path, at.stamp, known.away, known, budget)
  if (at.noBlocks) {
    if (!allowed(budget, 'asks')) return { is: 'later' }
    if (isOnlineOnly(path)) return away(path, at.stamp, ONLINE_ONLY_CODE, undefined, budget)
  }
  if (!allowed(budget, 'reads')) return { is: 'later' }
  const read = readFileAt(path)
  const document = read === null ? null : check(parsed(read.text))
  remember(path, { stamp: read?.stamp ?? at.stamp, document, away: null, askedAt: 0 })
  return answer(document)
}

/** The document `examine` found, or null for none, away and later alike. */
const documentOf = <T>(examined: Examined<T>): T | null => (examined.is === 'document' ? examined.document : null)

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

/** The documents under the folder `dir` (absolute) that pass `check` for their name's key, at most `DOCUMENT_LIMIT`. */
function documentsIn<T>(dir: string, check: (key: PublicKeyHex) => Check<T>, budget: Budget): T[] {
  const found: T[] = []
  const seen = new Set<PublicKeyHex>()
  for (const entry of entriesIn(dir, budget)) {
    const key = DOCUMENT_NAME.exec(entry.name)?.[1]
    if (key === undefined || seen.has(key)) continue
    seen.add(key)
    // A path away or left for later is no document in this pass; a `later` has marked the pass short.
    const document = documentOf(examine(join(dir, `${key}.json`), check(key), budget))
    if (document !== null) found.push(document)
    if (found.length === DOCUMENT_LIMIT) break
  }
  return found
}

const textOf = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** Where a pass writes: the identity folder (`<workspace>/.aleph/identity`), and the folders its writes have walked. */
interface Place {
  root: string
  checked: Set<string>
}

/**
 * Makes sure the file at `path` under the place's root holds a valid document: leaves a
 * file that passes `check`, writes nothing where the file is away (kept online
 * only), creates the file where nothing stands, and writes `value` over
 * anything else. A writer writes only what this computer knows, so it spends nothing of a pass's
 * budget.
 */
function writeChecked<T>({ root, checked }: Place, path: string, value: T, check: Check<T>): WriteOutcome {
  const examined = examine(path, check, null)
  if (examined.is !== 'none') return 'exists'
  const text = textOf(value)
  if (fileAt(path).kind === 'missing') {
    const made = writeNew(root, path, text, checked)
    if (made !== 'exists') return made
  }
  // A file that holds no document, or a name taken since the stat (a link included): written over, staged and renamed.
  return writeOver(root, path, text, checked)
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
  place: Place,
  where: Folder,
  statement: Statement<string>,
  of: (found: unknown, person: PublicKeyHex, device: PublicKeyHex) => T | null,
  value: T,
): WriteOutcome {
  const { issuer, subject } = statement
  // A key that is not hex would make a path outside the folder. What is written was checked before, and this holds it anyway.
  if (!isKey(issuer) || !isKey(subject)) return 'failed'
  return writeChecked(place, join(place.root, personPath(issuer, where, subject)), value, checkIn(of, issuer)(subject))
}

const found = (request: DeviceRequest | null, at: number): FoundRequest | null => (request === null ? null : { request, alive: aliveAt(request, at) })

/** One pass over the workspace folder `folder`, with a budget of its own. */
export function folderCarrier(folder: string): FolderCarrier {
  const root = join(folder, SETTINGS_DIR, IDENTITY)
  const budget: Budget = { names: NAME_BUDGET, reads: READ_BUDGET, asks: ASK_BUDGET, spent: false }
  const place: Place = { root, checked: new Set() }
  /** The document at a path looked up by name: one name of the budget, and nothing else of it. */
  const lookUp = <T>(name: string, check: Check<T>): T | null => (spend(budget, 'names') ? documentOf(examine(join(root, name), check, null)) : null)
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
    requests: (time) => documentsIn(join(root, REQUESTS), checkRequest, budget).flatMap((request) => found(request, time) ?? []),
    records: (person) => (isKey(person) ? documentsIn(join(root, person, 'devices'), checkIn(recordOf, person), budget) : []),
    request: (device, time) => (isKey(device) ? found(lookUp(requestPath(device), checkRequest(device)), time) : null),
    record: (person, device) => at(person, 'devices', device, recordOf),
    removal: (person, device) => at(person, 'removals', device, removalOf),
    holder: (person, device) => at(person, 'holders', device, holderOf),
    complete: () => !budget.spent,
    writeRequest: (request) => {
      const { device } = request
      return isKey(device) ? writeChecked(place, join(root, requestPath(device)), request, checkRequest(device)) : 'failed'
    },
    writeRecord: (record) => writeStatement(place, 'devices', record.statement, recordOf, record),
    writeRemoval: (removal) => writeStatement(place, 'removals', removal, removalOf, removal),
    writeHolder: (holder) => writeStatement(place, 'holders', holder, holderOf, holder),
    deleteRequest: (device) => {
      if (isKey(device)) rmSync(join(root, requestPath(device)), { force: true })
    },
  }
}
