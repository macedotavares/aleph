// What a block's text holds (FD3, docs/plans/fields.md): `date`, `link`,
// `number`, or nothing, as the index's triggers derive `blocks.type` from
// it (`contentKindSql`, electron/main/db/schema.ts). A row the window makes
// at the key (P4) carries it, as the main process will read it back, and
// `content-kind-sql.test.ts` holds the two to each other.

import type { ContentKind } from './types/block.js'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const STAMP = /[<[]\d{4}-\d{2}-\d{2}/
const DAY_LINK = new RegExp(`\\]\\[(${DAYS.join('|')}), `)

/** SQLite's `trim`: spaces only. */
function trimSpaces(s: string): string {
  return s.replace(/^ +| +$/g, '')
}

/** A block's content kind, from its text and its kind (a code block holds none). */
export function contentKind(content: string, kind: string | null): ContentKind | null {
  if (kind === 'code') return null
  if (STAMP.test(content) || DAY_LINK.test(content)) return 'date'
  if (content.includes('[[') || content.includes('://')) return 'link'
  const t = trimSpaces(content)
  if (t !== '' && /^[0-9.,+-]*$/.test(t) && /[0-9]/.test(t)) return 'number'
  return null
}
