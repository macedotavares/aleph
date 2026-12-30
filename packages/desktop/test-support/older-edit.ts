// An edit made outside Aleph on an older version of a file (backlog #1855, docs/plans/outside-edit-merge.md): an
// editor's buffer opened on a version Aleph wrote, changed and saved over the file later, its written mark kept
// as the buffer holds it, so the mark names the version the edit started from.
import { splitWrittenMark, writtenMarkLine } from '@aleph/org'

/** The text an editor saves from a buffer holding `older` (a file as Aleph wrote it, marked), its body changed by `change`. */
export function savedFromOlder(older: string, change: (body: string) => string): string {
  const { body, mark } = splitWrittenMark(older)
  if (mark === null) throw new Error('the older version holds no written mark')
  return change(body) + writtenMarkLine(mark)
}
