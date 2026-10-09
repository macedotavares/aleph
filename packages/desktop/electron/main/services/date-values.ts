// A Date field's value (docs/plans/datetime.md, DT1): a day, a moment or a
// range, kept in `bpv.value` as its value string, and in its own value block
// as the Org timestamp the file holds. The writer writes that block's
// stamp, bare, on the holder's drawer line (`ownLine`).

import { randomUUID } from 'node:crypto'
import { formatDateValue, formatOrgDate, parseDateValue, parseOrgDate } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { AppError, nowMs, type Ctx } from './context.js'

/**
 * Set a Date value to `value`, a value string, or '' for none. A repeater or
 * a warning the old stamp carried stays on the new one. A value still
 * pointing at a node of its own (a day, by a link written before DT1) gets
 * a block of its own.
 */
export function setDatePropertyValue(ctx: Ctx, valueId: string, value: string): void {
  const { db } = ctx
  const parsed = value === '' ? null : parseDateValue(value)
  if (value !== '' && parsed === null) throw AppError.invalidInput(`not a date value: ${value}`)
  const row = statement(
    db,
    `SELECT bpv.ref_block_id AS ref, vb.content AS content,
            (SELECT COUNT(*) FROM placements WHERE block_id = bpv.ref_block_id) AS placed,
            (SELECT COUNT(*) FROM placements WHERE parent_id = bpv.ref_block_id) AS children,
            (SELECT COUNT(*) FROM block_property_values o WHERE o.ref_block_id = bpv.ref_block_id) AS users
       FROM block_property_values bpv
       LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id
      WHERE bpv.id = ?`,
  ).get(valueId) as { ref: string | null; content: string | null; placed: number; children: number; users: number } | undefined
  if (row === undefined) throw AppError.notFound(valueId)

  const now = nowMs()
  const cookies = parseOrgDate(row.content ?? '')?.cookies ?? ''
  const text = parsed === null ? '' : formatOrgDate(parsed, cookies)
  const own = row.ref !== null && row.content !== null && row.placed === 0 && row.children === 0 && row.users === 1
  let ref = row.ref
  if (own) {
    statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(text, now, ref)
  } else {
    ref = randomUUID()
    statement(db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(
      ref,
      text,
      now,
      now,
    )
  }
  statement(db, 'UPDATE block_property_values SET ref_block_id = ?, value = ?, updated_at = ? WHERE id = ?').run(
    ref,
    parsed === null ? '' : formatDateValue(parsed),
    now,
    valueId,
  )
  ctx.requestOrgSync()
}

/** A Date value's first day, on `bpv`: its value string starts with it. */
export const DATE_FIRST_DAY_SQL = 'substr(bpv.value, 1, 10)'
/** A Date value's last day: its range's end, or its first. */
export const DATE_LAST_DAY_SQL =
  "(CASE WHEN instr(bpv.value, '/') > 0 THEN substr(bpv.value, instr(bpv.value, '/') + 1, 10) ELSE substr(bpv.value, 1, 10) END)"
/** `bp` is a Date field's row. */
export const DATE_FIELD_SQL = "bp.property_id IN (SELECT id FROM property_definitions WHERE type = 'date')"

/**
 * A Date value on `bpv` that the day `?` falls in, a day and a moment on it,
 * a range covering it. Binds two `?`: the day, twice.
 */
export const DATE_COVERS_DAY_SQL = `(${DATE_FIELD_SQL} AND ${DATE_FIRST_DAY_SQL} <= ? AND ${DATE_LAST_DAY_SQL} >= ?)`
