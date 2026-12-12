// A tag a Calendar level gives its nodes (backlog #59,
// docs/plans/calendar-tags.md). Settings › Calendar names one tag for every
// year, one for every month and one for every day. A node of the level
// carries it with no line in any file: the setting implies it. `block_tags`
// holds such a tag as a row marked `implied`, so every statement that reads
// a node's tags reads it with no change: the fields it gives, the Tags
// page's counts, a tag's list, a formula's slots.
//
// What writes, copies or keeps a node's tags reads `implied = 0`: the files,
// the document between your devices, the chips, a Template's copies, the
// Library's filing, and each test for a node that holds something. The rows
// are made by `settleCalendarTags` (`services/calendar-tags.ts`) at the end
// of a load and at each change of the setting, so the index stays what a
// load of the files builds.
//
// The index lists the implied rows alone, a few thousand over years of days,
// so a change of the setting never reads the whole table.

import type { Database } from 'better-sqlite3'

export function v53(db: Database): void {
  db.exec(`
    ALTER TABLE block_tags ADD COLUMN implied INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX idx_block_tags_implied ON block_tags(block_id, tag) WHERE implied = 1;
  `)
}
