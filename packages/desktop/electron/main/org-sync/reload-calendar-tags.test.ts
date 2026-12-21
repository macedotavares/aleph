// A reload by heading with a tag on each Calendar level (backlog #59,
// docs/plans/calendar-tags.md): the tag a level gives is a row no file
// writes, and a heading read anew has its tags written again. After every
// edit of the reload's catalogue, made to the files outside Aleph, the
// reloaded index holds what a load of the edited files builds, the rows the
// levels give among them: a day made in the file carries its level's tag, a
// day gone carries none, and a day retagged by hand keeps what its level
// gives. The fresh load takes the note of what the reloaded index lists as
// behind, as `reload-plan.test.ts` explains: a node renamed outside Aleph is
// listed by the reload, and its holders' lines read as following it in both.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone, present, type CalendarTagsSettings } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { loadFiles } from './load-files.js'
import { reloadByHeading } from './reload-plan.js'
import type { WorkspaceTexts } from './reload-types.js'
import { graphDiff } from './test-support.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import { behindNote, type BehindEntry } from '../services/labels-behind.js'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'
import { listRowsApart } from '../../../test-support/list-rows.js'
import { EDITS, NOW, UUID, corpus, graphText, load, oneEditAtSixSeeds, saved } from '../../../test-support/reload-harness.js'

/** A load of `texts` into a fresh index whose settings name `tags`, as an open's index holds its settings before its load, with the note of the nodes `behind`. */
function loadWith(texts: WorkspaceTexts, dir: string, tags: CalendarTagsSettings, behind?: ReadonlyMap<string, BehindEntry>): Database {
  const db = openDatabase(dir)
  writeSettingsToIndex(db, { ...settingsFromIndex(db), calendarTags: tags }, NOW)
  loadFiles(db, texts.text, { zone: hostTimeZone(), trash: texts.trash, now: NOW, ...(behind === undefined ? {} : { behind }) })
  return db
}

const implied = (db: Database) => db.prepare('SELECT COUNT(*) FROM block_tags WHERE implied = 1').pluck().get() as number

/** The corpus saved, edited by `change`, reloaded by heading and loaded afresh, each level carrying a tag: what differs. */
function compare(change: (before: WorkspaceTexts) => WorkspaceTexts): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-reload-calendar-tags-'))
  try {
    const first = load(corpus, join(root, 'first'))
    const before = saved(first)
    // Three of the corpus's tags, one a level.
    const ids = first
      .prepare(
        "SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id WHERE p.parent_id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position LIMIT 3",
      )
      .pluck()
      .all(TAGS_BLOCK_ID) as string[]
    first.close()
    const tags: CalendarTagsSettings = { year: present(ids[0]), month: present(ids[1]), day: present(ids[2]) }
    const kept = loadWith(before, join(root, 'kept'), tags)
    try {
      if (implied(kept) === 0) return 'the corpus has no Calendar node to carry a tag'
      const after = change(before)
      const reloaded = reloadByHeading(kept, before, after, {
        syncTagTemplate: (dd: Database, tag: string, at: number) => {
          syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at)
        },
        now: NOW,
      })
      if (!reloaded.ok) return `refused: ${reloaded.reason}`
      const counts = listRowsApart(kept, 'the kept list counts after the reload')
      if (counts !== '') return counts
      const fresh = loadWith(after, join(root, 'fresh'), tags, behindNote(kept))
      try {
        const known = new Set([...after.text.matchAll(UUID), ...after.trash.matchAll(UUID)].map((m) => m[0]))
        return graphDiff(graphText(kept, known), graphText(fresh, known))
      } finally {
        fresh.close()
      }
    } finally {
      kept.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('a reload by heading, each Calendar level carrying a tag (#59)', () => {
  it('holds what a load builds with no edit at all', () => {
    expect(compare((before) => before)).toBe('')
  })

  for (const name of Object.keys(EDITS)) {
    it(`after one edit: ${name}`, () => {
      const ran = oneEditAtSixSeeds(name, compare)
      expect(ran.applied).toBeGreaterThan(0)
      expect(ran.failures).toBe('')
    }, 60_000)
  }
})
