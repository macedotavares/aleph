// A version's text by its blob id (backlog #1855, docs/plans/outside-edit-merge.md): a file's written mark names
// the git blob id of the text Aleph wrote, and History's object store holds every version it kept under that id,
// so the version an edit made outside Aleph started from is read straight from it, as a merge's base.
import { createGit } from './git.js'

const BLOB = /^[0-9a-f]{40}$/u

/** The text of the blob `blob` in History's repository `repo`, or null when the id is malformed or the store lacks it. */
export function historyBlobText(gitPath: string, repo: string, blob: string): string | null {
  if (!BLOB.test(blob)) return null
  try {
    return createGit(gitPath, repo).runSync(['cat-file', 'blob', blob])
  } catch {
    // why: a blob History never kept (a version overwritten within its quiet wait, or History newly on) is no base; the merge then removes nothing.
    return null
  }
}
