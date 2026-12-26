// The kinds of file a workspace folder holds, told by their paths
// (`@aleph/org`'s `folder.ts` names them): what the walk of the index
// (`./file-scope.ts`) asks of a path before it reads a block.

import { ANCHOR_FILE, DAYS_BLOCK_ID, ROOT_BLOCK_ID, SHARED_BLOCK_ID, sharedFile, startsSharedFile } from '@aleph/org'

export { sharedIdOf } from '@aleph/org'

export const YEAR_FILE = /^calendar\/(\d{4})\.org$/u
export const MONTH_FILE = /^calendar\/(\d{4})-(\d{2})\.org$/u
export const LIBRARY_FILE = /^library\/(-?\d+)-(\d{2})\.org$/u

/** The level of a file's headings from which rows are ordinary (#1977): above it, a date's file holds its years, months and days. */
export function minRowLevel(path: string): number {
  return MONTH_FILE.test(path) ? 1 : YEAR_FILE.test(path) ? 2 : path === ANCHOR_FILE.get(DAYS_BLOCK_ID) ? 3 : 0
}

/**
 * Whether a catch-up step renders the file at `path` by its pages (E107,
 * docs/plans/e107-catch-up-memory.md, decision 3): a Library month, the one
 * kind of file that grows with the workspace. Every other file stays small
 * at every size, and a step renders it whole.
 */
export function rendersByPages(path: string): boolean {
  return LIBRARY_FILE.test(path)
}

/**
 * Whether what starts no file under `parent` is written at the end of Home's
 * file: Root's rows beside its anchors, and what the Shared node holds that
 * can start no file in `shared/` (`serializeFolder`).
 */
export const endsHome = (parent: string): boolean => parent === ROOT_BLOCK_ID || parent === SHARED_BLOCK_ID

/** The file the node `id` starts under the Shared node, `shared/<id>.org`; null for an id that names no file. */
export const sharedFileOf = (id: string): string | null => (startsSharedFile(id) ? sharedFile(id) : null)
