// What an old index hands a rebuild (`readLocalState`): the org files it recorded, so a rebuild reads Aleph's copy of
// one the folder lacks (backlog #2019, docs/plans/returning-files.md, decision 11), apart from the `.aleph/` copies'
// records it already carried. And what a rebuild names for the shared record (#2031): the blocks the old index held
// that the new one lacks (`droppedBy`), kept to Aleph's last write of the files when the rebuild can't vouch for the
// old index (`lastWriteIds`). And the shared nodes' rooms (docs/plans/shared-node.md, D9, D11), which a rebuild of the
// files can't read where the folder lacks the manifest still, and their stays, which the workspace's document keeps.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from './db/index.js'
import { markIndexDirty, recordFound } from './org-file-state.js'
import { recordFile } from './workspace-files.js'
import { NO_LOCAL_STATE, buildIndex, carryLocalState, droppedBy, lastWriteIds, readLocalState } from './local-state.js'
import { loadWorkspace } from './org-sync/load.js'
import { updateBlock } from './services/block-edits.js'
import { deferredLabelsFrom, settleLabels } from './services/labels.js'

let root: string
let db: Database

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-local-state-'))
  db = openDatabase(root)
})

afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

/** A block `id` in `into`, placed under `parent` when given. */
function block(into: Database, id: string, parent: string | null = null): void {
  into.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)').run(id, id)
  into.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)').run(`p-${id}`, id, parent, 'a')
}

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:END:\n`
/** Copies that hold one file, `home.org`, with two headings. */
const copies = { readAll: () => new Map([['home.org', `* Call the plumber\n${drawer('id-plumber')}* Buy oat milk\n${drawer('id-milk')}`]]) }

describe('the local state an old index hands a rebuild', () => {
  it('names the org files the index recorded, apart from the records of the folder’s copies', () => {
    recordFound(
      db,
      new Map([
        ['home.org', { blob: 'a'.repeat(40), size: 10, mtimeMs: 1 }],
        ['library/2026-10.org', { blob: 'b'.repeat(40), size: 20, mtimeMs: 2 }],
      ]),
      [],
    )
    recordFile(db, 'trash.org', 'c'.repeat(64), 3)
    const local = readLocalState(db)
    expect([...(local?.orgFiles ?? [])].sort()).toEqual(['home.org', 'library/2026-10.org'])
    expect([...(local?.records.keys() ?? [])]).toEqual(['trash.org'])
  })

  it('names none from an index that keeps no record of the org files', () => {
    db.exec('DROP TABLE org_files')
    expect(readLocalState(db)?.orgFiles).toEqual([])
  })
})

describe('the shared nodes’ rooms through a rebuild', () => {
  const ROOM = {
    node_id: 'id-trip',
    room: 'ab'.repeat(32),
    relay: 'wss://relay.example',
    opened_at: '2026-12-23T10:15:00Z',
    owner: 'cd'.repeat(32),
    theirs: 1,
    stay: 2,
  }
  const rooms = (of: Database) => of.prepare('SELECT * FROM shared_rooms').all()

  it('are read from the old index, written into the one built and carried into the one swapped in', () => {
    db.prepare(
      'INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs, stay) VALUES (@node_id, @room, @relay, @opened_at, @owner, @theirs, @stay)',
    ).run(ROOM)
    const local = readLocalState(db)
    expect(local?.rooms).toEqual([ROOM])
    buildIndex(root, 'built.db', '', () => undefined, { ...NO_LOCAL_STATE, rooms: [ROOM] })
    const built = openDatabase(root, 'built.db')
    try {
      expect(rooms(built)).toEqual([ROOM])
      built.prepare('DELETE FROM shared_rooms').run()
      carryLocalState(built, db)
      expect(rooms(built)).toEqual([ROOM])
    } finally {
      built.close()
    }
  })

  it('are none from an index made before them', () => {
    db.exec('DROP TABLE shared_rooms')
    expect(readLocalState(db)?.rooms).toEqual([])
  })

  it('know nobody from an index made before whose a node is joined its room (v78)', () => {
    // An index from before these columns had none of the Graph's triggers on the rooms either (v79), and one of them reads `theirs`.
    db.exec('DROP TRIGGER graph_pending_room_insert; DROP TRIGGER graph_pending_room_delete; DROP TRIGGER graph_pending_room_theirs')
    db.exec('ALTER TABLE shared_rooms DROP COLUMN owner; ALTER TABLE shared_rooms DROP COLUMN theirs; ALTER TABLE shared_rooms DROP COLUMN stay')
    db.prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES (?, ?, ?, ?)').run(ROOM.node_id, ROOM.room, ROOM.relay, ROOM.opened_at)
    expect(readLocalState(db)?.rooms).toEqual([{ ...ROOM, owner: null, theirs: 0, stay: 0 }])
  })

  it('hold the stay at 0 from an index made before a room recorded one (v80)', () => {
    db.exec('ALTER TABLE shared_rooms DROP COLUMN stay')
    db.prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs) VALUES (?, ?, ?, ?, ?, ?)').run(
      ROOM.node_id,
      ROOM.room,
      ROOM.relay,
      ROOM.opened_at,
      ROOM.owner,
      ROOM.theirs,
    )
    expect(readLocalState(db)?.rooms).toEqual([{ ...ROOM, stay: 0 }])
  })
})

// The stays the person holds and those that ended (docs/plans/accepted-stay.md, 6.2): the workspace's document keeps
// them, and a rebuild carries them beside the rooms.
describe('the shared nodes’ stays through a rebuild', () => {
  const HELD = {
    node_id: 'id-trip',
    room: 'ab'.repeat(32),
    stay: 3,
    relay: 'wss://relay.example',
    opened_at: '2026-12-23T10:15:00Z',
    owner: 'cd'.repeat(32),
    theirs: 1,
  }
  const ENDED = { node_id: 'id-trip', room: 'ab'.repeat(32), stay: 1, by_choice: 0 }
  const stays = (of: Database) => [of.prepare('SELECT * FROM shared_stays').all(), of.prepare('SELECT * FROM shared_stays_ended').all()]

  it('are read from the old index, written into the one built and carried into the one swapped in', () => {
    db.prepare(
      'INSERT INTO shared_stays (node_id, room, stay, relay, opened_at, owner, theirs) VALUES (@node_id, @room, @stay, @relay, @opened_at, @owner, @theirs)',
    ).run(HELD)
    db.prepare('INSERT INTO shared_stays_ended (node_id, room, stay, by_choice) VALUES (@node_id, @room, @stay, @by_choice)').run(ENDED)
    const local = readLocalState(db)
    expect(local?.stays).toEqual({ held: [HELD], ended: [ENDED] })
    buildIndex(root, 'built.db', '', () => undefined, { ...NO_LOCAL_STATE, stays: { held: [HELD], ended: [ENDED] } })
    const built = openDatabase(root, 'built.db')
    try {
      expect(stays(built)).toEqual([[HELD], [ENDED]])
      built.exec('DELETE FROM shared_stays; DELETE FROM shared_stays_ended')
      carryLocalState(built, db)
      expect(stays(built)).toEqual([[HELD], [ENDED]])
    } finally {
      built.close()
    }
  })

  it('are none from an index made before them (v81)', () => {
    db.exec('DROP TABLE shared_stays; DROP TABLE shared_stays_ended')
    expect(readLocalState(db)?.stays).toEqual({ held: [], ended: [] })
  })
})

// The rows the person moved out of a shared node (docs/plans/moved-out-row.md, step 2): the workspace's document keeps them,
// and a rebuild carries them as it carries the stays.
describe('the rows moved out of a shared node through a rebuild', () => {
  const ROW = { node_id: 'id-trip', block_id: 'id-ferry', id: 'id-take', taken_at: 1_800_000_000_000, point: '[{"peer":"7","counter":3}]' }
  const rows = (of: Database) => of.prepare('SELECT * FROM shared_taken_out').all()

  it('are read from the old index, written into the one built and carried into the one swapped in', () => {
    db.prepare('INSERT INTO shared_taken_out (node_id, block_id, id, taken_at, point) VALUES (@node_id, @block_id, @id, @taken_at, @point)').run(ROW)
    expect(readLocalState(db)?.takenOut).toEqual([ROW])
    buildIndex(root, 'built.db', '', () => undefined, { ...NO_LOCAL_STATE, takenOut: [ROW] })
    const built = openDatabase(root, 'built.db')
    try {
      expect(rows(built)).toEqual([ROW])
      built.exec('DELETE FROM shared_taken_out')
      carryLocalState(built, db)
      expect(rows(built)).toEqual([ROW])
    } finally {
      built.close()
    }
  })

  it('are none from an index made before them (v82)', () => {
    db.exec('DROP TABLE shared_taken_out')
    expect(readLocalState(db)?.takenOut).toEqual([])
  })
})

// The Trash's entries from a node someone else shared that wait for its rows (#2287, v86): no file holds them.
describe('the entries of a shared node that wait, through a rebuild', () => {
  const ENTRY = { node_id: 'id-trip', root_id: 'id-pack', entry: '{"taken":{"root":"id-pack","tables":[]},"trash":[]}' }
  const rows = (of: Database) => of.prepare('SELECT * FROM shared_trash_waiting').all()

  it('are read from the old index, written into the one built and carried into the one swapped in', () => {
    db.prepare('INSERT INTO shared_trash_waiting (node_id, root_id, entry) VALUES (@node_id, @root_id, @entry)').run(ENTRY)
    expect(readLocalState(db)?.theirTrash).toEqual([ENTRY])
    buildIndex(root, 'built.db', '', () => undefined, { ...NO_LOCAL_STATE, theirTrash: [ENTRY] })
    const built = openDatabase(root, 'built.db')
    try {
      expect(rows(built)).toEqual([ENTRY])
      built.exec('DELETE FROM shared_trash_waiting')
      carryLocalState(built, db)
      expect(rows(built)).toEqual([ENTRY])
    } finally {
      built.close()
    }
  })

  it('are none from an index made before them (v86)', () => {
    db.exec('DROP TABLE shared_trash_waiting')
    expect(readLocalState(db)?.theirTrash).toEqual([])
  })
})

describe('what a rebuild names for the shared record (#2031)', () => {
  it('readLocalState names the blocks the index holds and whether it held an edit the files lack', () => {
    block(db, 'id-home')
    block(db, 'id-note', 'id-home')
    db.prepare("INSERT INTO org_file_state (id, sha256, size, written_at, dirty, build) VALUES (1, '', 0, 0, 0, 'test')").run()
    const local = readLocalState(db)
    // A fresh index holds the anchors too (Root, Home and the rest).
    expect(local?.blocks).toEqual(expect.arrayContaining(['id-home', 'id-note']))
    expect(local?.blocks).toHaveLength(db.prepare('SELECT count(*) FROM blocks').pluck().get() as number)
    expect(local?.dirty).toBe(false)
    markIndexDirty(db)
    expect(readLocalState(db)?.dirty).toBe(true)
    db.exec('DROP TABLE org_file_state')
    expect(readLocalState(db)?.dirty).toBe(false)
  })

  it('droppedBy names what the new index lacks with the lists it stood in, and keeps to `written` when given', () => {
    for (const id of ['id-home', 'id-plumber', 'id-milk']) block(db, id, id === 'id-home' ? null : 'id-home')
    const was = readLocalState(db)
    if (was === null) throw new Error('the old index did not read')
    const fresh = openDatabase(join(root, 'fresh'))
    try {
      block(fresh, 'id-home')
      const dropped = droppedBy(fresh, was)
      expect([...dropped.blocks].sort()).toEqual(['id-milk', 'id-plumber'])
      expect(dropped.lists).toEqual(['id-home'])
      expect(droppedBy(fresh, was, new Set(['id-plumber']))).toEqual({
        blocks: ['id-plumber'],
        lists: ['id-home'],
        missed: { placed: ['id-milk'], lists: ['id-home'], unplaced: [] },
      })
      expect(droppedBy(fresh, { blocks: [], placements: was.placements })).toEqual({ blocks: [], lists: [] })
    } finally {
      fresh.close()
    }
  })

  it('droppedBy names an unplaced block the last write lacked as missed, unplaced', () => {
    block(db, 'id-home')
    db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES ('id-loose', '', 0, 0)").run()
    const was = readLocalState(db)
    if (was === null) throw new Error('the old index did not read')
    const fresh = openDatabase(join(root, 'fresh'))
    try {
      block(fresh, 'id-home')
      const missed = droppedBy(fresh, was, new Set<string>()).missed
      expect(missed?.unplaced).toContain('id-loose')
      expect(missed?.placed).not.toContain('id-loose')
    } finally {
      fresh.close()
    }
  })

  it('lastWriteIds is null for a clean index whose recorded files all loaded, and when the caller gave the text', () => {
    const loaded = new Map([['home.org', '']])
    expect(lastWriteIds({ orgFiles: ['home.org'], dirty: false }, loaded, copies)).toBeNull()
    expect(lastWriteIds({ orgFiles: ['home.org', 'library/2026-10.org'], dirty: true }, null, copies)).toBeNull()
  })

  it('lastWriteIds reads the copies’ heading ids when the index held an edit the files lack, or a recorded file did not load', () => {
    // The joined text holds the anchors' headings too (Root, Home, the Library, the Calendar).
    const holdsBoth = (ids: ReadonlySet<string> | null) => ids !== null && ids.has('id-plumber') && ids.has('id-milk')
    expect(holdsBoth(lastWriteIds({ orgFiles: ['home.org'], dirty: true }, new Map([['home.org', '']]), copies))).toBe(true)
    expect(holdsBoth(lastWriteIds({ orgFiles: ['home.org', 'library/2026-10.org'], dirty: false }, new Map([['home.org', '']]), copies))).toBe(true)
  })
})

// A rename's labels waiting for its end (#2427): the wait is in no file, so a rebuild carries it, and the labels
// follow once at the end, from the name before the typing.
describe('the labels that wait for a rename to end, through a rebuild', () => {
  const LIST = 'ls000000-0000-4000-a000-000000000001'
  const NOTE = 'ls000000-0000-4000-a000-000000000002'
  const head = (level: number, title: string, id: string) =>
    `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-06 Tue 10:00]\n:END:\n`
  /** The files while the rename is typed: the node's own heading holds its new name, the note's link the name before. */
  const files = (name: string) =>
    head(1, 'Root', '00000000-0000-0000-0000-000000000001') +
    head(2, 'Library', '00000000-0000-0000-0000-000000000002') +
    head(3, name, LIST) +
    head(3, `Take [[id:${LIST}][Harbour list]] along`, NOTE)
  const load = (into: Database, text: string): void => {
    loadWorkspace(into, text)
  }
  const note = (into: Database) => into.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)

  it('is carried into the index built and the one swapped in, and the labels follow once', () => {
    loadWorkspace(db, files('Harbour list'))
    const ctx = { db, requestOrgSync: () => {} }
    updateBlock(ctx, LIST, 'Harbour list, N', null, { labels: 'later' })
    updateBlock(ctx, LIST, 'Harbour list, North', null, { labels: 'later' })
    const local = readLocalState(db)
    if (local === null) throw new Error('the old index did not read')
    buildIndex(root, 'built.db', files('Harbour list, North'), load, local)
    const built = openDatabase(root, 'built.db')
    try {
      expect(deferredLabelsFrom(built, LIST)).toBe('Harbour list')
      const rebuilt = { db: built, requestOrgSync: () => {} }
      expect(settleLabels(rebuilt, LIST)).not.toBeNull()
      expect(note(built)).toBe(`Take [[id:${LIST}][Harbour list, North]] along`)
      expect(settleLabels(rebuilt, LIST)).toBeNull()
    } finally {
      built.close()
    }
    // The swap behind the window carries it too.
    buildIndex(root, 'swapped.db', files('Harbour list, North'), load, NO_LOCAL_STATE)
    const swapped = openDatabase(root, 'swapped.db')
    try {
      carryLocalState(swapped, db)
      expect(deferredLabelsFrom(swapped, LIST)).toBe('Harbour list')
    } finally {
      swapped.close()
    }
  })
})
