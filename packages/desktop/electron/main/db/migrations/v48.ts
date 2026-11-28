// The blocks a tag's template copies, by the tag (EA15b part 14, E82,
// docs/plans/ea15-the-budgets.md). A tag's carriers in the document
// (`../../document/translator.ts`), its rename (`renameTag` in
// `../../services/blocks.ts`), its replace (`../../services/tag-replace.ts`)
// and the document's rename of a tag (`../../document/applier.ts`) each read
// `blocks` by `template_tag`, which no index covered: the whole table, 2 ms
// at 10,000 blocks, 7 ms at 28,000, about 250 ms at a million, at every
// tag delete or rename and its undo. Few blocks are a template's copy, so
// the index holds those alone.

import type { Database } from 'better-sqlite3'

export function v48(db: Database): void {
  db.exec('CREATE INDEX idx_blocks_template_tag ON blocks(template_tag) WHERE template_tag IS NOT NULL')
}
