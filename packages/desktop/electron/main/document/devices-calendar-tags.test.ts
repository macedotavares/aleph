// A Calendar level's tag across two devices (backlog #59,
// docs/plans/calendar-tags.md). The document between your devices carries
// the setting, a leaf a level, and no day's record holds the tag: each
// device makes the rows from the setting it shares. A day one device makes
// carries the tag on the other once it arrives, and a level cleared on one
// is cleared on both.

import { describe, expect, it } from 'vitest'
import type { Database } from 'better-sqlite3'
import { dayBlockId, present } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/org'
import { createBlock } from '../services/block-edits.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { settleCalendarTags } from '../services/calendar-tags.js'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'
import { documentState } from './test-support.js'
import { exchange, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

/** The day level's tag chosen or cleared on a device, as its session's settings store writes it. */
function chooseDayTag(d: Device, tagId: string | null): void {
  const now = settingsFromIndex(d.ctx.db)
  writeSettingsToIndex(d.ctx.db, { ...now, calendarTags: { ...now.calendarTags, day: tagId } }, d.clock.now)
  settleCalendarTags(d.ctx.db)
}

const tagRows = (db: Database, id: string) =>
  (db.prepare('SELECT tag, implied FROM block_tags WHERE block_id = ? ORDER BY tag').all(id) as Array<{ tag: string; implied: number }>).map(
    (r) => `${r.tag}${r.implied === 1 ? ' (implied)' : ''}`,
  )

/** A device's step reaches the other. */
function crossed(a: Device, b: Device): void {
  a.clock.now += 60_000
  b.clock.now += 60_000
  settled(a)
  settled(b)
  exchange([a, b])
}

describe('a Calendar level’s tag, across two devices (#59)', () => {
  it('reaches the other device by the setting alone, and no day’s record holds it', async () => {
    await withDevices((a, b) => {
      const tag = present(
        a.ctx.db
          .prepare(
            "SELECT b.id, b.content FROM blocks b JOIN placements p ON p.block_id = b.id WHERE p.parent_id = ? AND b.content != '' ORDER BY p.position LIMIT 1",
          )
          .get(TAGS_BLOCK_ID) as { id: string; content: string } | undefined,
        'a tag in the walk’s workspace',
      )
      const implied = [`${tag.content} (implied)`]
      const first = dayBlockId(2031, 3, 4)
      createBlock(a.ctx, 'A row on the first day', null, getOrCreateDate(a.ctx, 2031, 3, 4).dayId, 'a0')
      crossed(a, b)

      chooseDayTag(a, tag.id)
      expect(tagRows(a.ctx.db, first)).toEqual(implied)
      crossed(a, b)
      expect(tagRows(b.ctx.db, first)).toEqual(implied)
      same(a, b, 'after the day level takes a tag')
      // The document keeps the setting, and the day's record names no tag.
      for (const d of [a, b]) expect(documentState(d.doc.store).blocks[first]?.['tags']).toBeUndefined()

      // A day the other device makes carries it there from its making, and here once it arrives.
      const second = getOrCreateDate(b.ctx, 2031, 3, 5).dayId
      createBlock(b.ctx, 'A row on the second day', null, second, 'a0')
      expect(tagRows(b.ctx.db, second)).toEqual(implied)
      crossed(a, b)
      expect(tagRows(a.ctx.db, second)).toEqual(implied)
      same(a, b, 'after the other device makes a day')

      // Cleared on the second device: both carry none.
      chooseDayTag(b, null)
      crossed(a, b)
      for (const d of [a, b]) {
        expect(tagRows(d.ctx.db, first)).toEqual([])
        expect(tagRows(d.ctx.db, second)).toEqual([])
      }
      same(a, b, 'after the level is cleared')
    })
  })
})
