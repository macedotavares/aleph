// Whether another of your computers holds a document apart from this one's (backlog #1952,
// docs/plans/attachments-cleared-by-lineage.md): it may name files in `assets/` that no log this one takes tells of.
// Clean up waits for such a computer until 90 days after it was last seen (backlog #1430).

import { existsSync } from 'node:fs'
import { LOGS_KEPT_MS, NAMED_HEAD, type DeviceFile, type DocumentFolder, type LogFile, type Rejoined } from './folder.js'
import { sameSeed } from './lineage.js'
import type { BucketStore } from './store.js'

/** What the check reads of the folder. */
export type OthersFolder = Pick<DocumentFolder, 'others' | 'readDevice' | 'hasFacts' | 'deviceTimes' | 'logs' | 'logHead'>

/** How far this computer has heard a device's log of a day. */
export type HeardLogs = Pick<BucketStore, 'heard'>

/** Another computer as the folder tells of it. */
interface Other {
  device: string
  facts: DeviceFile | null
  logs: readonly LogFile[]
}

/**
 * Whether another computer's document is apart from `mine`, this document's seed, and it was seen in the last
 * LOGS_KEPT_MS (backlog #1430): a computer that never opens again would hold Clean up for good. Seen again, it counts
 * again. A phone never counts.
 */
export function othersApart(folder: OthersFolder, store: HeardLogs, at: { mine: string | null; now: number }): boolean {
  return folder.others().some((device) => {
    const facts = folder.readDevice(device)
    if (facts?.kind === 'phone') return false
    const other = { device, facts, logs: folder.logs(device) }
    return isApart(folder, store, { ...other, mine: at.mine }) && !longUnseen(folder, other, at.now)
  })
}

/**
 * Whether a computer is apart. Its `device.json` names another seed, or a log of its does: sync can bring either first.
 * A closed computer that wrote no base counts, where `lineageStands` leaves it out, since its edits wait in its app
 * data. Facts that are there and won't read count as apart until they do. A file or log that names no seed counts as
 * together. A computer that joined again counts until what it wrote while apart is heard (`rejoined`): its facts can
 * come before its log.
 */
function isApart(folder: OthersFolder, store: HeardLogs, other: Other & { mine: string | null }): boolean {
  const { device, facts, logs, mine } = other
  if (facts === null && folder.hasFacts(device)) return true
  if (facts?.rejoined !== undefined && !heardMark(store, other, facts.rejoined)) return true
  return !sameSeed(facts?.seed ?? null, mine) || logs.some((log) => logApart(folder, log, mine))
}

/**
 * Whether a computer was last seen more than LOGS_KEPT_MS ago: false while no time tells. The latest sign counts,
 * whichever file carries it. Its own clock gives when it last ran or was used, when it wrote its files, and its logs'
 * days; those times are wrong where that clock is, or where a copy or a restored backup set them. This computer's
 * clock gives when each file last changed on this disk, which no sync service sets: a file that came lately was seen
 * lately, whatever it says. So a time of the other's that is still ahead tells nothing, and one of this computer's
 * that is ahead means its clock moved, and no time can be trusted.
 */
function longUnseen(folder: OthersFolder, { device, facts, logs }: Other, now: number): boolean {
  const file = folder.deviceTimes(device)
  // Its facts are kept online only: what they say of its last run isn't known until they are here.
  if (file === null && folder.hasFacts(device)) return false
  const here = [file?.changed ?? 0, ...logs.map((log) => log.changedHere)]
  if (here.some((t) => t > now)) return false
  const its = [facts?.seen ?? 0, facts?.used ?? 0, file?.written ?? 0, ...logs.flatMap((log) => [log.mtime, dayStart(log.day)])]
  const last = Math.max(0, ...here, ...its.filter((t) => t <= now))
  return last > 0 && now - last > LOGS_KEPT_MS
}

/** The start of a log's day, `YYYY-MM/DD`, in ms. */
const dayStart = (day: string): number => Date.parse(day.replace('/', '-'))

/**
 * Whether this computer has heard a device's log as far as its mark. A day folded since is smaller, and heard whole; the
 * log a join retires is folded and empty, and has nothing of it yet (`retireLogs`). That computer takes its log away
 * once a base holds it and LOGS_KEPT_MS passed on its own clock, the one the mark's day is of: a log gone by then is
 * held by the base, and one missing before it has still to come (#1430).
 */
function heardMark(store: HeardLogs, { device, facts, logs }: Other, mark: Rejoined | null): boolean {
  if (mark === null) return false
  const heard = store.heard(device, mark.day)
  if (heard !== undefined && (heard.offset >= mark.end || (heard.folded === 1 && heard.offset > NAMED_HEAD))) return true
  const itsClock = Math.max(facts?.seen ?? 0, facts?.used ?? 0, dayStart(logs.at(-1)?.day ?? mark.day))
  return !logs.some((log) => log.day === mark.day) && itsClock - dayStart(mark.day) > LOGS_KEPT_MS
}

/** Whether a log holds records of another seed. One kept online only isn't opened, which would download it: `inStep` waits for it until it is heard. */
function logApart(folder: OthersFolder, log: LogFile, mine: string | null): boolean {
  if (log.away !== undefined || log.size <= NAMED_HEAD) return false
  try {
    return !sameSeed(folder.logHead(log.path).seed, mine)
  } catch (err) {
    // why: a log gone since the listing was retired by its computer; one that is there and won't open counts as apart, since what it holds is unknown.
    if (!existsSync(log.path)) return false
    console.error(`[document] the log ${log.path} could not be read:`, err)
    return true
  }
}
