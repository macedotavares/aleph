// Whether another of your computers holds a document apart from this one's (backlog #1952,
// docs/plans/attachments-cleared-by-lineage.md): it may name files in `assets/` that no log this one takes tells of.

import { existsSync } from 'node:fs'
import type { DocumentFolder } from './folder.js'
import { sameSeed } from './lineage.js'

/** What the check reads of the folder. */
export type OthersFolder = Pick<DocumentFolder, 'others' | 'readDevice' | 'hasFacts' | 'logs' | 'logHead'>

/** A named log's first bytes, before its records (`folder.ts`). */
const NAMED_HEAD = 16

/**
 * Whether another computer's document is apart from `mine`, this document's seed. Its `device.json` names another seed,
 * or a log of its does: sync can bring either first. A closed computer that wrote no base counts, where `lineageStands`
 * leaves it out, since its edits wait in its app data. Facts that are there and won't read count as apart until they do.
 * A phone, and a file or log that names no seed, count as together.
 */
export function othersApart(folder: OthersFolder, mine: string | null): boolean {
  return folder.others().some((device) => {
    const facts = folder.readDevice(device)
    if (facts === null && folder.hasFacts(device)) return true
    if (facts?.kind === 'phone') return false
    return !sameSeed(facts?.seed ?? null, mine) || folder.logs(device).some((log) => logApart(folder, log, mine))
  })
}

/** Whether a log holds records of another seed. One kept online only isn't opened, which would download it: `inStep` waits for it until it is heard. */
function logApart(folder: OthersFolder, log: { path: string; size: number; away?: string }, mine: string | null): boolean {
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
