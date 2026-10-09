// Date values at load (docs/plans/datetime.md, DT1). A Date field's value is
// an active Org timestamp in the file, held by a value block of its own, and
// its value string in `bpv.value`. This pass settles what the drawer lines
// gave:
//
// - A stamp line (`:hora: <2026-10-08 Thu 14:00-15:30>`), loaded as text,
//   takes its value string.
// - A link to a calendar day (`:hora: [[id:<day>][2026-10-01]]`, how every
//   build before DT1 wrote a date) becomes the day value, its date read from
//   the day's place under Calendar, in a block of its own. The save after
//   the load writes `<2026-10-01 Thu>`: a one-way transition.
// - A value block holding a bare value string (a label brought back from a
//   link whose day had gone) holds its stamp.
//
// Anything else stays as it was: a link to a node of its own, an empty
// value, text that isn't a date. It writes the index raw: a load is no user
// action.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { formatDateValue, formatOrgDate, parseDateValue, parseOrgDate } from '@aleph/shared'
import { calendarDayDates } from '../services/calendar-blocks.js'

export function settleDateValues(db: Database, now: number): void {
  const rows = db
    .prepare(
      `SELECT bpv.id AS id, bpv.value AS value, bpv.ref_block_id AS ref, vb.content AS content,
              (SELECT COUNT(*) FROM placements WHERE block_id = bpv.ref_block_id) AS placed
         FROM block_property_values bpv
         JOIN block_properties bp ON bp.id = bpv.property_id
         JOIN property_definitions pd ON pd.id = bp.property_id
         LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id
        WHERE pd.type = 'date' AND bpv.ref_block_id IS NOT NULL`,
    )
    .all() as Array<{ id: string; value: string; ref: string; content: string | null; placed: number }>
  if (rows.length === 0) return
  const days = calendarDayDates(db)
  const setValue = db.prepare('UPDATE block_property_values SET value = ? WHERE id = ?')
  const repoint = db.prepare('UPDATE block_property_values SET ref_block_id = ?, value = ? WHERE id = ?')
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  )
  const setContent = db.prepare('UPDATE blocks SET content = ? WHERE id = ?')
  for (const r of rows) {
    const day = days.get(r.ref)
    if (day !== undefined) {
      const v = parseDateValue(day)!
      const own = randomUUID()
      insertBlock.run(own, formatOrgDate(v), now, now)
      repoint.run(own, day, r.id)
      continue
    }
    if (r.placed > 0 || r.content === null) continue
    const text = r.content.trim()
    const stamp = parseOrgDate(text)
    if (stamp !== null) {
      const value = formatDateValue(stamp.value)
      if (value !== r.value) setValue.run(value, r.id)
      continue
    }
    const bare = parseDateValue(text)
    if (bare !== null) {
      setContent.run(formatOrgDate(bare), r.ref)
      setValue.run(formatDateValue(bare), r.id)
    }
  }
}
