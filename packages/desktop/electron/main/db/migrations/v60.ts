import type { Database } from 'better-sqlite3'

// The log of the texts a write left to build (docs/plans/built-text.md, D9,
// stage 3). These triggers write into `builds_owed` (v59) what a write can
// change in a built row's text, and `services/built-settle.ts` settles it:
// the drain settles the rows (`b`) in the call that wrote, and the session's
// steps settle the whole tags (`t`) once the writes pause, each tag's rows
// as rows to step through (`s`).
//
// What each write logs:
// - a row's own tags, one given, taken or changed, when the tag has a text
//   formula or the row has a line: the row (`b`);
// - its values, one added, changed, moved or taken, and its property rows
//   made, taken or moved, when it has a line: the row;
// - its line made, its typed text changed, or building turned back on: the
//   row;
// - the text of a value's node with no place of its own (a value typed in a
//   cell): each holder with a line;
// - a tag's switch, `:TEXT_BY: formula`, set or taken off; its formula row
//   edited, placed, moved or taken; the tag itself trashed or restored: the
//   tag (`t`);
// - a field bound to a tag or unbound, and a tag's Extends: each tag with a
//   formula that has the tag in its lineage;
// - a definition's type, Set by or number of values, a definition trashed or
//   restored, and the workspace's numbers: every tag with a formula.
//
// Each trigger's condition is a lookup by key, so a write on a row no tag
// builds logs nothing. A load rests them and logs every tag with a formula
// at its end (`../../org-sync/load.ts`), and so does this migration, so a
// kept index holds what a load builds.

const ROW = 'b'
const TAG = 't'
/** The written row's block, after and before. */
const NEW_BLOCK = 'NEW.block_id'
const OLD_BLOCK = 'OLD.block_id'

/**
 * One row of the log, of `kind`, for each id `select` gives that meets
 * `also` (a condition on `o.id`), unless it is there. No conflict clause:
 * an upsert's own ON CONFLICT overrides a trigger's, so the trigger checks
 * for the row itself (v24, v46).
 */
const owe = (kind: string, select: string, also = '1') => `
  INSERT INTO builds_owed (kind, id)
    SELECT DISTINCT '${kind}', o.id FROM (${select}) o
     WHERE o.id IS NOT NULL AND ${also} AND NOT EXISTS (SELECT 1 FROM builds_owed w WHERE w.kind = '${kind}' AND w.id = o.id);`

/** One id. */
const one = (kind: string, id: string, also = '1') => owe(kind, `SELECT ${id} AS id`, also)

/** Whether a row has a line: a tag builds it, or building stopped on it. */
const hasLine = (row: string) => `EXISTS (SELECT 1 FROM built_rows r WHERE r.block_id = ${row})`

/** Whether a tag, by name, has a text formula. */
const hasFormula = (name: string) =>
  `EXISTS (SELECT 1 FROM tag_lineage l JOIN tag_text_formulas f ON f.tag_id = l.tag_id WHERE l.tag = ${name} AND l.depth = 0)`

/** A row, when it has a line. */
const lined = (row: string) => one(ROW, row, hasLine('o.id'))

/** A value's holder, the row whose property row it is in, when it has a line. */
const holder = (row: string) => lined(`(SELECT bp.block_id FROM block_properties bp WHERE bp.id = ${row}.property_id)`)

/** Each tag with a formula whose lineage holds the tag of name `name`: itself, or one that extends it. */
const formulaTagsReaching = (name: string) =>
  owe(TAG, `SELECT l.tag_id AS id FROM tag_lineage l JOIN tag_text_formulas f ON f.tag_id = l.tag_id WHERE l.ancestor = ${name}`)

/** Each tag with a formula whose lineage holds the tag block `id`, and the tag itself when it has one. */
const formulaTagsReachingId = (id: string) =>
  owe(TAG, `SELECT l.tag_id AS id FROM tag_lineage l JOIN tag_text_formulas f ON f.tag_id = l.tag_id WHERE l.ancestor_id = ${id}`) +
  owe(TAG, `SELECT f.tag_id AS id FROM tag_text_formulas f WHERE f.tag_id = ${id}`)

/** Every tag with a formula, when `also` holds. */
const everyFormulaTag = (also = '1') => owe(TAG, 'SELECT tag_id AS id FROM tag_text_formulas', also)

/** The tags with a formula a block is placed directly under, when the block is a formula row (or `any`, any block). */
const formulaParents = (id: string, any: boolean) =>
  owe(
    TAG,
    `SELECT p.parent_id AS id FROM placements p JOIN tag_text_formulas f ON f.tag_id = p.parent_id WHERE p.block_id = ${id}`,
    any ? '1' : `(SELECT kind FROM blocks WHERE id = ${id}) = 'formula'`,
  )

/** A placement's parent, when it is a tag with a formula. */
const formulaParent = (row: string) => owe(TAG, `SELECT f.tag_id AS id FROM tag_text_formulas f WHERE f.tag_id = ${row}.parent_id`)

/** Whether a placement's parent is a tag with a formula. */
const underFormulaTag = (row: string) => `EXISTS (SELECT 1 FROM tag_text_formulas f WHERE f.tag_id = ${row}.parent_id)`

/** What trashing or restoring a block owes: a tag with a formula, a formula row under one, a definition. */
const trashed = (id: string) =>
  one(TAG, `(SELECT f.tag_id FROM tag_text_formulas f WHERE f.tag_id = ${id})`) +
  formulaParents(id, false) +
  everyFormulaTag(`EXISTS (SELECT 1 FROM property_definitions d WHERE d.id = ${id})`)

/** The workspace's numbers: a key of `workspace_settings` under `numbers`. */
const numbersKey = (row: string) => `${row}.key LIKE '["numbers",%'`

/** What a row's own tags, property rows, values and line owe: the row (`b`). */
const ROW_TRIGGERS = `
  CREATE TRIGGER builds_owed_tag_insert AFTER INSERT ON block_tags
    WHEN NEW.implied = 0 AND ${hasFormula('NEW.tag')}
  BEGIN ${one(ROW, NEW_BLOCK)} END;
  CREATE TRIGGER builds_owed_tag_delete AFTER DELETE ON block_tags
    WHEN OLD.implied = 0 AND (${hasLine(OLD_BLOCK)} OR ${hasFormula('OLD.tag')})
  BEGIN ${one(ROW, OLD_BLOCK)} END;
  CREATE TRIGGER builds_owed_tag_update AFTER UPDATE OF block_id, tag, implied ON block_tags
    WHEN ${hasLine(NEW_BLOCK)} OR ${hasLine(OLD_BLOCK)} OR ${hasFormula('NEW.tag')} OR ${hasFormula('OLD.tag')}
  BEGIN ${one(ROW, NEW_BLOCK)} ${one(ROW, OLD_BLOCK)} END;

  CREATE TRIGGER builds_owed_property_insert AFTER INSERT ON block_properties
  BEGIN ${lined(NEW_BLOCK)} END;
  CREATE TRIGGER builds_owed_property_delete AFTER DELETE ON block_properties
  BEGIN ${lined(OLD_BLOCK)} END;
  CREATE TRIGGER builds_owed_property_update AFTER UPDATE OF block_id, property_id, value ON block_properties
  BEGIN ${lined(NEW_BLOCK)} ${lined(OLD_BLOCK)} END;

  CREATE TRIGGER builds_owed_value_insert AFTER INSERT ON block_property_values
  BEGIN ${holder('NEW')} END;
  CREATE TRIGGER builds_owed_value_delete AFTER DELETE ON block_property_values
  BEGIN ${holder('OLD')} END;
  CREATE TRIGGER builds_owed_value_update AFTER UPDATE OF property_id, value, ref_block_id, position ON block_property_values
  BEGIN ${holder('NEW')} ${holder('OLD')} END;

  CREATE TRIGGER builds_owed_line_insert AFTER INSERT ON built_rows
    WHEN NEW.stopped = 0
  BEGIN ${one(ROW, NEW_BLOCK)} END;
  CREATE TRIGGER builds_owed_line_update AFTER UPDATE OF typed, stopped ON built_rows
    WHEN NEW.stopped = 0 AND (OLD.typed IS NOT NEW.typed OR OLD.stopped IS NOT NEW.stopped)
  BEGIN ${one(ROW, NEW_BLOCK)} END;

  CREATE TRIGGER builds_owed_value_node AFTER UPDATE OF content ON blocks
    WHEN OLD.content IS NOT NEW.content AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = NEW.id)
      AND EXISTS (SELECT 1 FROM block_property_values v WHERE v.ref_block_id = NEW.id)
  BEGIN ${owe(
    ROW,
    'SELECT bp.block_id AS id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
      'JOIN built_rows r ON r.block_id = bp.block_id WHERE v.ref_block_id = NEW.id',
  )} END;
`

/** What a tag's switch, its formula row and the tag in the Trash owe: the tag (`t`). */
const TAG_TRIGGERS = `
  CREATE TRIGGER builds_owed_switch_insert AFTER INSERT ON tag_text_formulas
  BEGIN ${one(TAG, 'NEW.tag_id')} END;
  CREATE TRIGGER builds_owed_switch_delete AFTER DELETE ON tag_text_formulas
  BEGIN ${one(TAG, 'OLD.tag_id')} END;

  CREATE TRIGGER builds_owed_formula_text AFTER UPDATE OF content, kind ON blocks
    WHEN (OLD.content IS NOT NEW.content OR OLD.kind IS NOT NEW.kind) AND (NEW.kind = 'formula' OR OLD.kind = 'formula')
  BEGIN ${formulaParents('NEW.id', true)} END;
  CREATE TRIGGER builds_owed_formula_place_insert AFTER INSERT ON placements
    WHEN ${underFormulaTag('NEW')}
  BEGIN ${formulaParent('NEW')} END;
  CREATE TRIGGER builds_owed_formula_place_delete AFTER DELETE ON placements
    WHEN ${underFormulaTag('OLD')}
  BEGIN ${formulaParent('OLD')} END;
  CREATE TRIGGER builds_owed_formula_place_update AFTER UPDATE OF block_id, parent_id, position ON placements
    WHEN ${underFormulaTag('NEW')} OR ${underFormulaTag('OLD')}
  BEGIN ${formulaParent('NEW')} ${formulaParent('OLD')} END;

  CREATE TRIGGER builds_owed_trash_insert AFTER INSERT ON trash
  BEGIN ${trashed(NEW_BLOCK)} END;
  CREATE TRIGGER builds_owed_trash_delete AFTER DELETE ON trash
  BEGIN ${trashed(OLD_BLOCK)} END;
`

/** What a binding, an Extends link, a definition's settings and the numbers owe: the tags with formulas they reach. */
const REACH_TRIGGERS = `
  CREATE TRIGGER builds_owed_binding_insert AFTER INSERT ON tag_properties
  BEGIN ${formulaTagsReaching('NEW.tag')} END;
  CREATE TRIGGER builds_owed_binding_delete AFTER DELETE ON tag_properties
  BEGIN ${formulaTagsReaching('OLD.tag')} END;
  CREATE TRIGGER builds_owed_binding_update AFTER UPDATE OF tag, property_id ON tag_properties
  BEGIN ${formulaTagsReaching('NEW.tag')} ${formulaTagsReaching('OLD.tag')} END;

  CREATE TRIGGER builds_owed_extends_insert AFTER INSERT ON tag_extends
  BEGIN ${formulaTagsReachingId('NEW.tag_id')} END;
  CREATE TRIGGER builds_owed_extends_delete AFTER DELETE ON tag_extends
  BEGIN ${formulaTagsReachingId('OLD.tag_id')} END;
  CREATE TRIGGER builds_owed_extends_update AFTER UPDATE OF tag_id, parent_id ON tag_extends
  BEGIN ${formulaTagsReachingId('NEW.tag_id')} ${formulaTagsReachingId('OLD.tag_id')} END;

  CREATE TRIGGER builds_owed_definition_update AFTER UPDATE OF type, set_by, multi ON property_definitions
    WHEN OLD.type IS NOT NEW.type OR OLD.set_by IS NOT NEW.set_by OR OLD.multi IS NOT NEW.multi
  BEGIN ${everyFormulaTag()} END;

  CREATE TRIGGER builds_owed_numbers_insert AFTER INSERT ON workspace_settings
    WHEN ${numbersKey('NEW')}
  BEGIN ${everyFormulaTag()} END;
  CREATE TRIGGER builds_owed_numbers_update AFTER UPDATE ON workspace_settings
    WHEN (${numbersKey('NEW')} OR ${numbersKey('OLD')}) AND (OLD.key IS NOT NEW.key OR OLD.value IS NOT NEW.value)
  BEGIN ${everyFormulaTag()} END;
  CREATE TRIGGER builds_owed_numbers_delete AFTER DELETE ON workspace_settings
    WHEN ${numbersKey('OLD')}
  BEGIN ${everyFormulaTag()} END;
`

export function v60(db: Database): void {
  db.exec(ROW_TRIGGERS)
  db.exec(TAG_TRIGGERS)
  db.exec(REACH_TRIGGERS)
  db.exec("INSERT INTO builds_owed (kind, id) SELECT 't', tag_id FROM tag_text_formulas")
}
