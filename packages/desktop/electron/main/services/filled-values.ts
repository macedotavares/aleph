/**
 * When a property value holds something, as SQL over `bpv`
 * (block_property_values) joined `LEFT JOIN blocks vb ON vb.id =
 * bpv.ref_block_id`.
 *
 * A property row alone proves nothing. A tag's schema gives every tagged
 * block a row for each field, empty until the user fills it, and `+` on a
 * field makes a value pointing at an empty block before a key is typed.
 * Neither is a value. A ref-backed value holds what its block holds; the
 * stored `bpv.value` is only its label.
 */
export const VALUE_IS_FILLED_SQL =
  "((bpv.ref_block_id IS NULL AND TRIM(COALESCE(bpv.value, '')) != '') " +
  "OR (vb.id IS NOT NULL AND TRIM(vb.content) != '' " +
  'AND vb.id NOT IN (SELECT block_id FROM trash)))'

/** The ids of property rows holding at least one filled value. */
export const FILLED_PROPERTY_ROW_IDS_SQL =
  'SELECT bpv.property_id FROM block_property_values bpv ' +
  'LEFT JOIN blocks vb ON vb.id = bpv.ref_block_id ' +
  `WHERE ${VALUE_IS_FILLED_SQL}`
