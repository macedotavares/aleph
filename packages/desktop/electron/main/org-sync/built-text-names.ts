// The rows whose file names their building tag (docs/plans/built-text.md,
// D8): a row that carries two tags with a text formula writes
// `:TEXT_BY: #tag`, read at each render from the index. A tag gaining or
// losing its formula, or going into the Trash or out of it, changes that for
// every row that carries it beside another such tag, with no write to the
// row's own rows: these temporary triggers name those rows to the writer, as
// its own triggers name a written row (`org-writer.ts`).

import type { Database } from 'better-sqlite3'

/** The writer's table of changed blocks (`watched-changes.ts`, `CHANGES`). */
const INTO = 'temp.org_changes'

/** The rows carrying the tag `tag` (an id) beside another tag with a formula, named unless they are. */
const carriersBeside = (tag: string) => `
  INSERT INTO ${INTO} (id) SELECT DISTINCT bt.block_id FROM main.block_tags bt
   WHERE bt.tag = (SELECT content FROM main.blocks WHERE id = ${tag}) AND bt.implied = 0
     AND NOT EXISTS (SELECT 1 FROM ${INTO} c WHERE c.id = bt.block_id)
     AND EXISTS (SELECT 1 FROM main.block_tags o JOIN main.tag_lineage l ON l.tag = o.tag AND l.depth = 0
                 JOIN main.tag_text_formulas f ON f.tag_id = l.tag_id
                  WHERE o.block_id = bt.block_id AND o.implied = 0 AND f.tag_id != ${tag});`

const isFormulaTag = (id: string) => `EXISTS (SELECT 1 FROM main.tag_text_formulas WHERE tag_id = ${id})`

/** A switch set or taken off, a tag with a formula into the Trash or out of it. */
const INSTALL = `
  CREATE TEMP TRIGGER IF NOT EXISTS org_text_by_switch_insert AFTER INSERT ON main.tag_text_formulas
  BEGIN ${carriersBeside('NEW.tag_id')} END;
  CREATE TEMP TRIGGER IF NOT EXISTS org_text_by_switch_delete AFTER DELETE ON main.tag_text_formulas
  BEGIN ${carriersBeside('OLD.tag_id')} END;
  CREATE TEMP TRIGGER IF NOT EXISTS org_text_by_trash_insert AFTER INSERT ON main.trash WHEN ${isFormulaTag('NEW.block_id')}
  BEGIN ${carriersBeside('NEW.block_id')} END;
  CREATE TEMP TRIGGER IF NOT EXISTS org_text_by_trash_delete AFTER DELETE ON main.trash WHEN ${isFormulaTag('OLD.block_id')}
  BEGIN ${carriersBeside('OLD.block_id')} END;
`

const UNINSTALL = `
  DROP TRIGGER IF EXISTS temp.org_text_by_switch_insert;
  DROP TRIGGER IF EXISTS temp.org_text_by_switch_delete;
  DROP TRIGGER IF EXISTS temp.org_text_by_trash_insert;
  DROP TRIGGER IF EXISTS temp.org_text_by_trash_delete;
`

/** Start naming those rows to the writer: once its table of changed blocks is made. */
export function installTextByNames(db: Database): void {
  db.exec(INSTALL)
}

/** Stop naming them. */
export function uninstallTextByNames(db: Database): void {
  db.exec(UNINSTALL)
}
