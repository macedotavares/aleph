// SQLite -> the folder of org files, rendered whole.
//
// Port of the Rust `org::sync`. A session's saves go through `OrgWriter`,
// which renders only what changed (P2); these render the whole index, for
// the open's writes, the idle check and the tests.

import type { Database } from 'better-sqlite3'
import { serialize, serializeFolder } from '@aleph/org'
import { loadSerializeData } from './serialize-data.js'

/** What a render put in the folder's files (EA12a): each file's text, and every block they carry. */
export interface RenderedFolder {
  files: Map<string, string>
  written: Set<string>
}

/** The index rendered whole, as the folder's files. */
export function renderFolder(db: Database): RenderedFolder {
  const written = new Set<string>()
  const files = serializeFolder(loadSerializeData(db), written)
  return { files, written }
}

/** The index as one text, with every block it carries: the walk the folder's files are cut from. */
export interface WrittenOrg {
  text: string
  written: Set<string>
}

/**
 * The index rendered whole as one text, Root as the index holds it: what
 * the tests read, and a merge's own side (`mergeOrg` reads one text).
 */
export function renderWorkspace(db: Database): WrittenOrg {
  const written = new Set<string>()
  const text = serialize(loadSerializeData(db), written)
  return { text, written }
}

/** `renderWorkspace`'s text. */
export function serializeWorkspace(db: Database): string {
  return renderWorkspace(db).text
}
