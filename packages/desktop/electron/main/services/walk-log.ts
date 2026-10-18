// The walk log (TR2, docs/plans/trails.md): what Aleph records as you move
// through the workspace, in `walks.db` beside the index. Nothing here reaches
// the org file or the index; TR3 reads the log into walks under rules of its
// own, and `scripts/walks.ts` prints it.
//
// The renderer reports views, peeks, the row holding the caret, and undo and
// redo (`report`). The main process adds the writes, after each call returns
// (`beforeCall`, from the IPC dispatcher), the window's focus and idle time
// (`walk-attention.ts`), and the workspace opening and closing. Each event
// carries the page on screen, the node of the last view.

import type { Database } from 'better-sqlite3'
import { WALK_RETENTION_DAYS, type KeptWalk, type WalkEventKind, type WalkReport } from '@aleph/shared'
import { openWalksDb } from '../db/walks/index.js'
import type { PreferenceStore } from '../preferences.js'
import { CHANNELS, type Placed } from './walk-channels.js'
import type { LoggedEvent } from './walk-rules.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** The shortest stretch without input recorded as idle. Every rule sits above it. */
export const IDLE_FLOOR_MS = 10_000

/** A repeat of the last action within this long extends it: typing in a row is one event. */
const REPEAT_MS = 30_000

export interface WalkLog {
  /** An event the renderer reports. */
  report(report: WalkReport): void
  /**
   * Before an IPC call: for a write, what logs it once the call returns; null
   * for a read. `index` is the workspace's index, read for a placement the
   * call may move or remove.
   */
  beforeCall(index: Database, channel: string, args: Record<string, unknown>): ((result: unknown) => void) | null
  /** The window gained or lost focus. */
  windowFocus(focused: boolean): void
  /** The system's idle time, in seconds, read while the window has focus. */
  idleSample(seconds: number): void
  /** The screen locked or unlocked, the machine slept or woke. */
  system(what: 'lock' | 'unlock' | 'suspend' | 'resume'): void
  isRecording(): boolean
  setRecording(on: boolean): void
  /**
   * The events from `since` on, in order (TR3): those with an id from
   * `fromId` up, when given, which a reader that keeps the rest asks for.
   */
  events(since: number, fromId?: number): LoggedEvent[]
  /**
   * The views' nodes, the latest first, up to `limit`, with ids below
   * `beforeId` when given: what Recent reads (TASKS.md, Sidebar).
   */
  recentViews(limit: number, beforeId?: number): Array<{ id: number; block: string }>
  /** The walks kept as trails (TR3), the latest first. */
  keptWalks(): KeptWalk[]
  /** Remember a walk kept as a trail. */
  keep(kept: KeptWalk): void
  /** Forget a trail kept from a walk: an undo of Keep. */
  forget(trailId: string): void
  /** The walks discarded as suggestions, by key. */
  discardedWalks(): Set<number>
  /** Discard a walk as a suggestion, or bring it back. */
  discard(key: number, discarded: boolean): void
  /** Ends what is open, records the close, and closes the file. */
  close(): void
}

export interface WalkLogOptions {
  preferences: PreferenceStore
  now?: () => number
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

/** Open the workspace's walk log in its index folder `dir`. */
export function openWalkLog(dir: string, opts: WalkLogOptions): WalkLog {
  return createWalkLog(openWalksDb(dir), opts)
}

/** The log over an open, migrated walks database: the file, or one in memory under test. */
export function createWalkLog(db: Database, opts: WalkLogOptions): WalkLog {
  const now = opts.now ?? Date.now
  const insert = db.prepare('INSERT INTO walk_events (at, kind, block, page, detail) VALUES (?, ?, ?, ?, ?)')
  const extend = db.prepare('UPDATE walk_events SET detail = ? WHERE id = ?')

  db.prepare('DELETE FROM walk_events WHERE at < ?').run(now() - WALK_RETENTION_DAYS * DAY_MS)
  // A kept walk whose events have gone: its trail is in the file, and no
  // walk reads by it any more.
  db.prepare('DELETE FROM kept_walks WHERE walk_key < (SELECT MIN(id) FROM walk_events)').run()
  db.prepare('DELETE FROM discarded_walks WHERE walk_key < (SELECT MIN(id) FROM walk_events)').run()
  const readEvents = db.prepare('SELECT id, at, kind, block, page, detail FROM walk_events WHERE at >= ? AND id >= ? ORDER BY at, id')
  const readViews = db.prepare(
    "SELECT id, block FROM walk_events WHERE kind = 'view' AND block IS NOT NULL AND id < ? ORDER BY id DESC LIMIT ?",
  )

  /** The node of the last view: the page on screen. */
  let page: string | null = null
  /** The last event written, while it is an action a repeat can extend. */
  let lastAction: { id: number | bigint; channel: string; block: string | null; detail: Record<string, unknown>; at: number } | null = null
  /** The undo or redo whose writes are arriving, between its start and its end. */
  let replaying: 'undo' | 'redo' | null = null
  /** When the current idle stretch started, while one is open. */
  let idleSince: number | null = null
  let lastIdle = 0
  let open = true

  const recording = () => open && opts.preferences.get().recordWalks

  function write(at: number, kind: WalkEventKind, block: string | null, detail: Record<string, unknown> | null): number | bigint | null {
    if (!recording()) return null
    lastAction = null
    try {
      return insert.run(at, kind, block, page, detail === null ? null : JSON.stringify(detail)).lastInsertRowid
    } catch (err) {
      // The log is a convenience: a failed write never fails what you did.
      console.error('[walks] an event was not recorded:', err)
      return null
    }
  }

  function endIdle(at: number): void {
    if (idleSince === null) return
    const since = idleSince
    idleSince = null
    if (at - since >= IDLE_FLOOR_MS) write(since, 'idle', null, { ms: at - since })
  }

  function action(channel: string, block: string | null, detail: Record<string, unknown>): void {
    const at = now()
    const last = lastAction
    // A save that only relabels links folds with its own kind: a rule leaves
    // those out, and an edit folded into one would go with it.
    const sameKind = last !== null && (last.detail['labels'] === true) === (detail['labels'] === true)
    if (last !== null && sameKind && last.channel === channel && last.block === block && at - last.at < REPEAT_MS && recording()) {
      const n = typeof last.detail['n'] === 'number' ? last.detail['n'] : 1
      // The links each save added (`linked`), all of them.
      const linked = [...new Set([...strings(last.detail['linked']), ...strings(detail['linked'])])]
      last.detail = { ...last.detail, n: n + 1, last: at, ...(linked.length > 0 ? { linked } : {}) }
      last.at = at
      try {
        extend.run(JSON.stringify(last.detail), last.id)
      } catch (err) {
        console.error('[walks] an event was not recorded:', err)
      }
      return
    }
    const full = { channel, ...detail, ...(replaying === null ? {} : { step: replaying }) }
    const id = write(at, 'action', block, full)
    if (id !== null) lastAction = { id, channel, block, detail: full, at }
  }

  write(now(), 'open', null, null)

  return {
    report(r) {
      const at = Number.isFinite(r.at) ? r.at : now()
      switch (r.kind) {
        case 'view':
          page = r.block
          write(at, 'view', r.block, {
            via: r.via,
            ...(r.section !== undefined ? { section: r.section } : {}),
            ...(r.stack !== undefined ? { stack: r.stack } : {}),
            ...(r.pathFrom !== undefined ? { pathFrom: r.pathFrom } : {}),
          })
          return
        case 'peek':
          write(at, 'peek', r.block, { host: r.host, open: r.open })
          return
        case 'row':
          write(at, 'row', r.block, { ms: r.ms, placement: r.placement, ...(r.title === true ? { title: true } : {}) })
          return
        case 'history':
          // Nothing folds across either end: the writes between are the step's.
          lastAction = null
          if (r.phase === 'start') {
            replaying = r.step
            return
          }
          replaying = null
          write(at, 'history', null, { step: r.step, ms: r.ms })
          return
      }
    },

    beforeCall(index, channel, args) {
      const use = CHANNELS[channel]
      if (use === undefined || typeof use === 'string' || !recording()) return null
      let compared: Record<string, unknown> | null = null
      try {
        const c = use.compare?.(index, args) ?? null
        if (c === 'same') return null
        compared = c
      } catch (err) {
        console.error(`[walks] ${channel} was not compared:`, err)
      }
      let before: Placed | null = null
      const id = use.placement === undefined ? undefined : args[use.placement]
      if (typeof id === 'string') {
        try {
          const row = index.prepare('SELECT block_id, parent_id FROM placements WHERE id = ?').get(id) as
            | { block_id: string; parent_id: string | null }
            | undefined
          if (row !== undefined) before = { block: row.block_id, parent: row.parent_id }
        } catch (err) {
          console.error(`[walks] ${channel}'s placement was not read:`, err)
        }
      }
      return result => {
        try {
          const t = use.target(args, result, before)
          action(channel, t.block, {
            ...(t.parent != null ? { parent: t.parent } : {}),
            ...(t.made !== undefined && t.made.length > 0 ? { made: t.made } : {}),
            ...t.detail,
            ...compared,
          })
        } catch (err) {
          console.error(`[walks] ${channel} was not recorded:`, err)
        }
      }
    },

    windowFocus(focused) {
      const at = now()
      if (!focused) endIdle(at)
      lastIdle = 0
      write(at, 'window', null, { focused })
    },

    idleSample(seconds) {
      const at = now()
      const ms = Math.max(0, seconds) * 1000
      // Input since the last sample ends the stretch, at the input.
      if (idleSince !== null && ms < lastIdle) endIdle(at - ms)
      if (idleSince === null && ms >= IDLE_FLOOR_MS) idleSince = at - ms
      lastIdle = ms
    },

    system(what) {
      const at = now()
      if (what === 'lock' || what === 'suspend') endIdle(at)
      write(at, 'system', null, { what })
    },

    isRecording: () => opts.preferences.get().recordWalks,

    setRecording(on) {
      if (on === opts.preferences.get().recordWalks) return
      // The switch is the last event of a recording, or the first.
      if (!on) write(now(), 'system', null, { what: 'recording-off' })
      opts.preferences.set({ recordWalks: on })
      if (on) write(now(), 'system', null, { what: 'recording-on' })
    },

    events(since, fromId = 0) {
      if (!open) return []
      const rows = readEvents.all(since, fromId) as Array<Omit<LoggedEvent, 'detail'> & { detail: string | null }>
      return rows.map(r => ({ ...r, detail: r.detail === null ? null : (JSON.parse(r.detail) as Record<string, unknown>) }))
    },

    recentViews(limit, beforeId) {
      if (!open) return []
      return readViews.all(beforeId ?? Number.MAX_SAFE_INTEGER, limit) as Array<{ id: number; block: string }>
    },
    keptWalks() {
      if (!open) return []
      // Newest first: a walk kept again, after an undo, reads by its latest trail.
      return (db.prepare('SELECT walk_key AS key, end_block AS "end", trail_id AS trailId FROM kept_walks ORDER BY kept_at DESC, rowid DESC').all() as KeptWalk[])
    },

    keep(kept) {
      if (!open) return
      db.prepare('INSERT OR REPLACE INTO kept_walks (trail_id, walk_key, end_block, kept_at) VALUES (?, ?, ?, ?)')
        .run(kept.trailId, kept.key, kept.end, now())
    },

    forget(trailId) {
      if (!open) return
      db.prepare('DELETE FROM kept_walks WHERE trail_id = ?').run(trailId)
    },

    discardedWalks() {
      if (!open) return new Set()
      return new Set(db.prepare('SELECT walk_key FROM discarded_walks').pluck().all() as number[])
    },

    discard(key, discarded) {
      if (!open) return
      if (discarded) db.prepare('INSERT OR REPLACE INTO discarded_walks (walk_key, discarded_at) VALUES (?, ?)').run(key, now())
      else db.prepare('DELETE FROM discarded_walks WHERE walk_key = ?').run(key)
    },

    close() {
      if (!open) return
      const at = now()
      endIdle(at)
      write(at, 'close', null, null)
      open = false
      try {
        db.close()
      } catch (err) {
        console.error('[walks] failed to close the log:', err)
      }
    },
  }
}
