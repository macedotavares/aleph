// Where another device's log is read from (EA13b, §5; backlog #2101). A take goes on from where the last one stopped,
// and reads a log from its start when that place is no longer the end of one of its records: a sync service put an older,
// shorter copy in its place, or one with other bytes. Going on from there would read nothing until the log grew past
// the place, and then the middle of a record as the start of one. The take (`take-import.ts`) and what says how much
// waits (`take-line.ts`) both ask here, so they agree. A record read twice reads as nothing new.
//
// Other bytes that happen to end a record at that very place can't be told from the log that was read: `heard` keeps
// where the read ended, and nothing of what it read.

import type { DocumentFolder, DocumentRecord } from './folder.js'
import type { Heard } from './store.js'

/** The bytes a record takes in a log beside its update: its bucket's number and its length (`folder.ts`). */
const RECORD_HEAD = 8

/** A log's records past what was heard of it, the place they start (0 for the log's start), where its last whole one ends, and whether it is folded. */
export interface UnheardRecords {
  records: DocumentRecord[]
  from: number
  end: number
  folded: boolean
}

/** What a log holds past `was`: all of it for one never heard, one folded or unfolded since, and one that holds no record's end where `was` stopped. */
export function readUnheard(folder: DocumentFolder, path: string, was: Heard | undefined): UnheardRecords {
  const { records, end, folded } = folder.readLogFrom(path, 0)
  const whole: UnheardRecords = { records, from: 0, end, folded }
  if (was === undefined || was.offset === 0 || folded !== (was.folded === 1)) return whole
  // Back from the last whole record's end, one record at a time: an append leaves few to pass.
  let at = end
  let i = records.length
  while (at > was.offset) {
    const last = records[--i]
    if (last === undefined) break
    at -= RECORD_HEAD + last[1].byteLength
  }
  return at === was.offset ? { records: records.slice(i), from: at, end, folded } : whole
}
