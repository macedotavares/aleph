// The values a property field's picker offers (docs/plans/split-blocks.md,
// seam 11), split out of block-properties.ts.

import { rawAll } from './sql-rows.js'
import { typedWords, type Block } from '@aleph/shared'
import { matchQuery, PICKER_SCOPE } from './search-match.js'
import { blockOfColumns, type Ctx } from './context.js'

// A value is offered while a holder outside the Trash holds it. A value has
// no place of its own, so a page's values stay out of the trash when the
// page goes there, and they were offered (your Morphine Band page,
// 2026-11-18). A value reading what the cell reads is left out. Values
// reading alike are one row, a node with a place before a value's own text:
// the list shows text alone, so a rating's "4" on every page was a column
// of identical rows.
const PROPERTY_VALUE_SUGGESTIONS_SQL = `WITH found AS (
       SELECT DISTINCT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
              EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id) AS placed
         FROM blocks b
         JOIN block_property_values bpv ON bpv.ref_block_id = b.id
         JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.property_id = ?
           AND bp.block_id NOT IN (SELECT block_id FROM trash)
           AND (? IS NULL OR b.id != ?)
           AND b.id NOT IN (SELECT block_id FROM trash)
           AND TRIM(b.content) != ''
           AND TRIM(b.content) != TRIM(?)
           AND NOT (instr(b.content, '[[id:') > 0
                    AND NOT EXISTS (SELECT 1 FROM placements pb WHERE pb.block_id = b.id))
           AND (? IS NULL OR b.rowid IN (SELECT rowid FROM search_words WHERE search_words MATCH ?))
     ), alike AS (
       SELECT *,
              ROW_NUMBER() OVER (PARTITION BY TRIM(content) ORDER BY placed DESC, updated_at DESC) AS nth,
              MAX(updated_at) OVER (PARTITION BY TRIM(content)) AS latest
         FROM found
     )
     SELECT id, content, type, created_at, updated_at, kind
       FROM alike
       WHERE nth = 1
       ORDER BY latest DESC
       LIMIT 8`

/**
 * Suggestions for a property value field — returns blocks already used as
 * values for the same property definition anywhere in the workspace,
 * optionally filtered by a substring of the block's content. Drives the
 * "pick from prior values" picker; selecting a result rebinds this value's
 * ref_block_id to the chosen block via `rebindPropertyValueRef`.
 *
 * Another cell's own mixed content ("Directed by @Chen Ka-wing", an unplaced
 * block holding a pill) is left out: it is that cell's text, and picking it
 * would share one block between two cells.
 */
export function propertyValueSuggestions(ctx: Ctx, propertyDefId: string, query: string, excludeBlockId: string | null): Block[] {
  // What was typed, by the search rule (S5): a value's words, each typed
  // word a beginning or one of its forms. `query` is what the cell reads.
  // better-sqlite3 binds positionally, so each repeat is supplied again.
  const match = matchQuery(typedWords(query), PICKER_SCOPE)
  const rows = rawAll(ctx.db, PROPERTY_VALUE_SUGGESTIONS_SQL, propertyDefId, excludeBlockId, excludeBlockId, query, match, match ?? '')
  return rows.map((row) => blockOfColumns(row))
}
