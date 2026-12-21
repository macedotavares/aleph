// The year files a save asks about with a month's (split from
// `./org-writer.ts`): a month's file that comes or goes may take its year's
// with it.

import { yearFile } from '@aleph/org'

const MONTH_FILE = /^calendar\/(\d{4})-\d{2}\.org$/u

/**
 * The year files a month's coming or going may take with it: of `files`, as
 * a save rendered them (a null for one the render writes nothing to), each
 * month's file that went or came, by `records`.
 */
export function yearsOf(files: ReadonlyMap<string, unknown>, records: ReadonlyMap<string, unknown>): string[] {
  const years = new Set<string>()
  for (const [path, text] of files) {
    const month = MONTH_FILE.exec(path)
    if (month !== null && (text === null) === records.has(path)) years.add(yearFile(Number(month[1])))
  }
  return [...years]
}
