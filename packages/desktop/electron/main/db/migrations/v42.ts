// V42: what a block's text holds (FD3, docs/plans/fields.md), in
// `blocks.type`: `date` (an Org timestamp, or a link to a day, read by its
// "Friday, 9 October" label), `link` (any other link, to a node, a file or
// the web), `number` (the whole text a number), or nothing. A search clause
// filters on it. Triggers write it whenever a block's text or kind is, on
// every path, the load included, so a kept index equals a rebuild; a code
// block's text is code, and its kind says so, so it holds none.

import type { Database } from 'better-sqlite3'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The kind, as SQL over the row `r` (`NEW`, or the table in the backfill). */
export function contentKindSql(r: string): string {
  const c = `${r}.content`
  const t = `trim(${c})`
  const dayLinks = DAYS.map(d => `${c} GLOB '*][[]${d}, *'`).join(' OR ')
  return `CASE
    WHEN ${r}.kind = 'code' THEN NULL
    WHEN ${c} GLOB '*<[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
      OR ${c} GLOB '*[[][0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
      OR ${dayLinks} THEN 'date'
    WHEN instr(${c}, '[[') > 0 OR instr(${c}, '://') > 0 THEN 'link'
    WHEN ${t} <> '' AND ${t} NOT GLOB '*[^0-9.,+-]*' AND ${t} GLOB '*[0-9]*' THEN 'number'
    ELSE NULL
  END`
}

export function v42(db: Database): void {
  const fresh =
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'blocks_content_kind_insert'").get() === undefined
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS blocks_content_kind_insert AFTER INSERT ON blocks BEGIN
      UPDATE blocks SET type = ${contentKindSql('NEW')} WHERE id = NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS blocks_content_kind_update AFTER UPDATE OF content, kind ON blocks BEGIN
      UPDATE blocks SET type = ${contentKindSql('NEW')} WHERE id = NEW.id;
    END;
    CREATE INDEX IF NOT EXISTS idx_blocks_type ON blocks(type) WHERE type IS NOT NULL;
  `)
  // Once, when the triggers arrive, for what was there before.
  if (fresh) db.exec(`UPDATE blocks SET type = ${contentKindSql('blocks')}`)
}
