// Date values at load (docs/plans/datetime.md, DT1). A Date field's value is
// an active Org timestamp in the file, held by a value block of its own, and
// its value string in `bpv.value`. A stamp line (`:hora: <2026-10-08 Thu
// 14:00-15:30>`, as Aleph or Emacs writes it), loaded as text, takes its
// value string here. Anything else stays as it was. It writes the index raw:
// a load is no user action.

import type { Database } from 'better-sqlite3'
import { formatDateValue, parseOrgDate } from '@aleph/shared'

export function settleDateValues(db: Database, among?: readonly string[]): void {
  // A reload's (EA11): the values of the blocks it touched.
  const rows = db
    .prepare(
      `SELECT bpv.id AS id, bpv.value AS value, vb.content AS content,
              (SELECT COUNT(*) FROM placements WHERE block_id = bpv.ref_block_id) AS placed
         FROM block_property_values bpv
         JOIN block_properties bp ON bp.id = bpv.property_id
         JOIN property_definitions pd ON pd.id = bp.property_id
         LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id
        WHERE pd.type = 'date' AND bpv.ref_block_id IS NOT NULL` +
        (among === undefined ? '' : ' AND bp.block_id IN (SELECT value FROM json_each(?))'),
    )
    .all(...(among === undefined ? [] : [JSON.stringify(among)])) as Array<{ id: string; value: string; content: string | null; placed: number }>
  const setValue = db.prepare('UPDATE block_property_values SET value = ? WHERE id = ?')
  for (const r of rows) {
    if (r.placed > 0 || r.content === null) continue
    const stamp = parseOrgDate(r.content.trim())
    if (stamp === null) continue
    const value = formatDateValue(stamp.value)
    if (value !== r.value) setValue.run(value, r.id)
  }
}
