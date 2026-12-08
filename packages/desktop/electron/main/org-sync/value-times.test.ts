// A field's value keeps its time across every read of its file (the backlog's
// item of 2026-11-24, docs/engine.md, Times, ids and the drawer). Aleph
// writes every value's heading, with its times, since
// docs/plans/fields-as-rows.md; these files are older ones, a value typed in
// a field a line in its holder's drawer, with no drawer of its own. A load
// reads its time from its id, a UUIDv7 holding the moment it was made. A
// value whose id holds no time takes its earliest holder's `:CREATED:`, which
// it can't be older than (`namedTime` in load.ts); a value written whole on
// its line, whose block the load makes again, its holder's. A value whose
// heading carries its times keeps them, as any heading does, and the save
// after a load writes each value's heading with the time the load gave it.
// Before this, each read gave such a value the read's own time, so after any
// sync, edit outside Aleph or rebuild it topped every list of nodes edited
// last.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { newBlockId } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from '../services/context.js'
import { recentBlocks } from '../services/block-search.js'
import { loadWorkspace } from './load.js'
import { reloadByHeading } from './reload-plan.js'
import { renderWorkspace } from './sync.js'

/** A minute's start, as a `:CREATED:` line holds a time. */
const minute = (ms: number) => Math.floor(ms / 60_000) * 60_000

// Every time here is UTC: the loads read the files in it.
const ZONE = 'UTC'
const stamp = (ms: number) => {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
  return `[${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${String(day)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}]`
}
const at = (iso: string) => Date.parse(iso)

const WORKSPACE_MADE = at('2026-09-01T08:00:00Z')
const KILN_MADE = at('2026-11-01T09:00:00Z')
const SHELF_MADE = at('2026-10-20T16:00:00Z')
const OLD_ROW_EDITED = at('2026-11-05T11:00:00Z')
const VALUE_MADE = at('2026-11-10T14:23:41.500Z')
const LATER_ROW_EDITED = at('2026-11-12T10:00:00Z')
const SECOND_VALUE_MADE = at('2026-11-15T07:41:09.250Z')
const HEADED_VALUE_MADE = at('2026-11-02T10:00:00Z')
const HEADED_VALUE_EDITED = at('2026-11-03T12:30:00Z')

const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const KILN = 'aa100000-0000-4000-a000-000000000001'
const SHELF = 'aa100000-0000-4000-a000-000000000002'
const OLD_ROW = 'aa100000-0000-4000-a000-000000000003'
const LATER_ROW = 'aa100000-0000-4000-a000-000000000004'
const CAROL = 'aa100000-0000-4000-a000-000000000005'
const FIRING = 'aa100000-0000-4000-a000-000000000010'
/** A value typed in the Free field, its id holding the moment it was made. */
const GLAZE = newBlockId(VALUE_MADE)
/** One typed later, added to the file by another device or an editor. */
const SECOND = newBlockId(SECOND_VALUE_MADE)
/** A value with rows under it, its heading carrying its times. */
const HEADED = newBlockId(at('2026-11-02T09:00:00Z'))
/** A value made before ids held a time (a UUIDv4), named by two holders. */
const OLD_VALUE = 'aa100000-0000-4000-a000-0000000000a1'

const h = (lvl: number, title: string, id: string, created: number, extra = '', updated?: number) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp(created)}\n` +
  `${updated === undefined ? '' : `:UPDATED: ${stamp(updated)}\n`}${extra}:END:\n`

const source = (kilnValues: string) =>
  h(1, 'Root', ROOT, WORKSPACE_MADE) +
  h(2, 'Home', HOME, WORKSPACE_MADE) +
  h(3, 'Kiln log', KILN, KILN_MADE, kilnValues) +
  h(4, 'Fired twice', HEADED, HEADED_VALUE_MADE, ':KIND: value\n', HEADED_VALUE_EDITED) +
  h(5, 'once on Monday', 'aa100000-0000-4000-a000-000000000020', HEADED_VALUE_MADE) +
  h(3, 'Shelf notes', SHELF, SHELF_MADE, `:firing: [[id:${OLD_VALUE}][Ash glaze]]\n`) +
  h(3, 'An older row', OLD_ROW, OLD_ROW_EDITED) +
  h(3, 'A row edited later', LATER_ROW, KILN_MADE, '', LATER_ROW_EDITED) +
  h(3, 'Carol', CAROL, WORKSPACE_MADE) +
  h(2, 'Properties', PROPERTIES, WORKSPACE_MADE) +
  h(3, 'firing', FIRING, WORKSPACE_MADE, ':TYPE: free\n:MULTI: true\n')

const KILN_VALUES =
  `:firing: [[id:${GLAZE}][Glaze fired at cone six]]\n` +
  `:firing+: Unloaded with [[id:${CAROL}][Carol]]\n` +
  `:firing+: [[id:${OLD_VALUE}][Ash glaze]]\n` +
  `:firing+: [[id:${HEADED}][Fired twice]]\n`
const SOURCE = source(KILN_VALUES)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-value-times-'))
  db = openDatabase(join(dir, 'kept'))
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const times = (d: Database, id: string) =>
  d.prepare('SELECT created_at AS created, updated_at AS updated FROM blocks WHERE id = ?').get(id) as
    | { created: number; updated: number }
    | undefined

/** The block of the value written whole on its line, found by its text: the load gives it a fresh id each time. */
const lineValue = (d: Database) =>
  d.prepare("SELECT id FROM blocks WHERE content = ?").pluck().get(`Unloaded with [[id:${CAROL}][Carol]]`) as string

/** Each value's times, as one read of the files leaves them. */
function valueTimes(d: Database) {
  return {
    glaze: times(d, GLAZE),
    line: times(d, lineValue(d)),
    old: times(d, OLD_VALUE),
    headed: times(d, HEADED),
  }
}

const EXPECTED = {
  glaze: { created: minute(VALUE_MADE), updated: minute(VALUE_MADE) },
  line: { created: KILN_MADE, updated: KILN_MADE },
  old: { created: SHELF_MADE, updated: SHELF_MADE },
  headed: { created: HEADED_VALUE_MADE, updated: HEADED_VALUE_EDITED },
}

describe("a field value's time", () => {
  it('a load reads it from its id, its holders or its heading, never the time of the read', () => {
    loadWorkspace(db, SOURCE, { zone: ZONE, now: at('2026-11-24T09:00:00Z') })
    expect(valueTimes(db)).toEqual(EXPECTED)
  })

  it('holds across a rebuild of the files a save writes, at another time', () => {
    loadWorkspace(db, SOURCE, { zone: ZONE, now: at('2026-11-24T09:00:00Z') })
    const saved = renderWorkspace(db).text
    const fresh = openDatabase(join(dir, 'fresh'))
    try {
      loadWorkspace(fresh, saved, { zone: ZONE, now: at('2026-11-30T18:00:00Z') })
      expect(valueTimes(fresh)).toEqual(EXPECTED)
    } finally {
      fresh.close()
    }
  })

  it('holds across a reload of its file changed outside Aleph, and a value the change adds takes its own', () => {
    loadWorkspace(db, SOURCE, { zone: ZONE, now: at('2026-11-24T09:00:00Z') })
    const before = { text: renderWorkspace(db).text, trash: '' }
    // Another device's sync, or an editor: the holder retitled, a value added
    // to its Properties outline before the first, a heading with its times
    // (docs/plans/fields-as-rows.md).
    const added = before.text
      .replace('* Kiln log\n', '* Kiln log, March\n')
      .replace(
        new RegExp(`^(\\*+) (Glaze fired at cone six\\n:PROPERTIES:\\n:ID: ${GLAZE}\\n)`, 'mu'),
        `$1 Crawled at the rim\n:PROPERTIES:\n:ID: ${SECOND}\n:CREATED: ${stamp(SECOND_VALUE_MADE)}\n:END:\n$1 $2`,
      )
    expect(added).toContain(`:ID: ${SECOND}\n`)
    expect(added).not.toBe(before.text)
    const reloaded = reloadByHeading(db, before, { text: added, trash: '' }, { now: at('2026-11-25T09:00:00Z') })
    expect(reloaded.ok).toBe(true)
    expect(valueTimes(db)).toEqual(EXPECTED)
    expect(times(db, SECOND)).toEqual({ created: minute(SECOND_VALUE_MADE), updated: minute(SECOND_VALUE_MADE) })
  })

  it('places it among the nodes edited last by that time, below a row edited after it', () => {
    loadWorkspace(db, SOURCE, { zone: ZONE, now: at('2026-11-24T09:00:00Z') })
    const order = recentBlocks(ctx, 50).map((b) => b.block.id)
    const where = (id: string) => order.indexOf(id)
    expect(where(GLAZE)).toBeGreaterThanOrEqual(0)
    expect(where(LATER_ROW)).toBeLessThan(where(GLAZE))
    expect(where(GLAZE)).toBeLessThan(where(OLD_ROW))
  })
})
