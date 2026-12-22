import type { Database } from 'better-sqlite3'

// Why a built row's last build failed (docs/plans/built-text.md, D11, stage
// 5). `built_rows.error` held the error's token (`#REF!`), which names five
// reasons at once; it now holds the reason (`cycle`, `trashed`, a formula's
// `FormulaWhy`), from which the row shows the token and, on hover, its words.
// The tokens stored before are cleared, and every tag with a text formula is
// logged for the steps (`t`), which build its rows again and store each
// failure's reason, as a load does.

export function v63(db: Database): void {
  db.exec(`
    UPDATE built_rows SET error = NULL WHERE error IS NOT NULL;
    INSERT INTO builds_owed (kind, id)
      SELECT 't', f.tag_id FROM tag_text_formulas f
       WHERE NOT EXISTS (SELECT 1 FROM builds_owed o WHERE o.kind = 't' AND o.id = f.tag_id);
  `)
}
