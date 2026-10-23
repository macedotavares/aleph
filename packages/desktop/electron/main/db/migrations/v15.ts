// Rows by the columns few of them fill (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): the clippings
// listed at every refresh, a PDF's row's clippings, the files in use, and a
// block's template copies, which a delete and an edit ask for, read these
// where they read every block.

import type { Database } from 'better-sqlite3'

export function v15(db: Database): void {
  db.exec(`
    CREATE INDEX idx_blocks_clippings ON blocks(id) WHERE kind = 'quote' AND clip_place IS NOT NULL;
    CREATE INDEX idx_blocks_clip_document ON blocks(clip_document) WHERE clip_document IS NOT NULL;
    CREATE INDEX idx_blocks_template_source ON blocks(template_source_id) WHERE template_source_id IS NOT NULL;
  `)
}
