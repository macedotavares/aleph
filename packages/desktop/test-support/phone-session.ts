// A phone's session beside the tests' computers (M6, session.test.ts and
// devices-phone.test.ts): the two computers with a phone over their folder,
// the argument its open takes, its steps run while the state says more
// waits, and its index held to a computer's.

import { expect } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone, type PhoneOpen, type PhoneState } from '@aleph/shared'
import { PhoneSession, type SessionHost } from '../electron/main/phone-engine/session.js'
import { withSavedDevices, type Device } from './devices.js'
import { stripOrgLinks } from '../electron/main/services/org-links.js'
import { drawn, tables, tablesApart, type Shape } from './index-tables.js'

/** The phone, as its host names it. */
export const PHONE = { id: '0f000000-0000-4000-8000-0000000000f1', name: 'A phone' }

/** What the host gives `open`: the workspace's folder, the phone's own data folder, and the phone; `id` null for a host that keeps none. */
export function phoneAsk(folder: string, data: string, id: string | null = PHONE.id): PhoneOpen {
  return { folder, data, zone: hostTimeZone(), device: { id, name: PHONE.name } }
}

/** Starts a phone's session over the computers' folder: its data folder's name, and what the test gives in the host's place. */
export type Open = (name?: string, host?: SessionHost) => PhoneSession

/**
 * The workspace on two computers, from a copy of the pair `saveDevices`
 * left under `pair`: `mac` the one the cases write on, its base whole in
 * the folder. `open` starts a phone's session over the same folder, its
 * data in a folder of its own by `name`, on the computer's clock; every
 * session closes after `fn`.
 */
export async function withPhones(pair: string, fn: (mac: Device, open: Open, other: Device) => void | Promise<void>): Promise<void> {
  await withSavedDevices(pair, async (mac, other) => {
    const folder = mac.doc.folder.folder
    const sessions: PhoneSession[] = []
    const open: Open = (name = 'phone', host = {}) => {
      const session = new PhoneSession(phoneAsk(folder, join(folder, '..', name)), { now: () => mac.clock.now, ...host })
      sessions.push(session)
      return session
    }
    try {
      await fn(mac, open, other)
    } finally {
      for (const session of sessions) session.close()
    }
  })
}

/** A phone opened and stepped until nothing waits: joined, read and in step. */
export function joined(open: Open, name?: string, host?: SessionHost): PhoneSession {
  const phone = open(name, host)
  expect(stepped(phone).state.phase).toBe('ready')
  return phone
}

/** What a run of steps came to. */
export interface Stepped {
  /** The nodes the steps named, each once. */
  changed: string[]
  /** Whether a step had every open page ask again. */
  whole: boolean
  steps: number
  state: PhoneState
}

/** `session` stepped while its state says more waits, as the host steps it. */
export function stepped(session: PhoneSession, limit = 20_000): Stepped {
  const changed = new Set<string>()
  let whole = false
  let steps = 0
  let state = session.state()
  while (state.more) {
    if (++steps > limit) throw new Error(`the session still says more waits after ${String(limit)} steps`)
    const step = session.step()
    for (const id of step.changed) changed.add(id)
    whole ||= step.whole
    state = step.state
  }
  return { changed: [...changed], whole, steps, state }
}

/** The tables a node is drawn from first: its row, its places, its tags, and its fields with their values. */
const NODE_TABLES = ['blocks', 'placements', 'block_tags', 'block_properties', 'block_property_values']

const blockIds = (db: Database): string[] => db.prepare('SELECT id FROM blocks').pluck().all() as string[]

/** The tables whose rows an index dates by its own clock as it writes them: the document holds no time of a place, a tag, a field or a value. */
const OWN_TIMES = ['placements', 'block_tags', 'block_properties', 'block_property_values']

const MINUTE = 60_000

/**
 * A row as two indexes can share it, one loaded from the files and one read
 * from the document. The times an index gives its own rows are left out. A
 * block's times are the document's, which keeps them to the minute. And a
 * field's text beside its values is read without its links: a load keeps
 * them there, where the app's own write and a read of the document keep the
 * text alone, the links being in the value's own line.
 */
const shared: Shape = (table, row) => {
  if (OWN_TIMES.includes(table)) {
    delete row['created_at']
    delete row['updated_at']
  }
  if (table === 'blocks') {
    for (const time of ['created_at', 'updated_at']) if (typeof row[time] === 'number') row[time] = Math.floor(row[time] / MINUTE) * MINUTE
  }
  if (table === 'block_properties' && typeof row['value'] === 'string') row['value'] = stripOrgLinks(row['value'])
}

/**
 * How two indexes read otherwise, table by table, the ids a read draws
 * named by what they belong to and each row as the two can share it
 * (`shared`); empty when alike. `only` names the tables compared, every
 * table unless given, and `leaveOut` those left out.
 */
export function indexesApart(
  a: Database,
  b: Database,
  names: readonly [string, string],
  which: { only?: readonly string[]; leaveOut?: readonly string[] } = {},
): string[] {
  const inB = new Set(blockIds(b))
  const both = new Set(blockIds(a).filter((id) => inB.has(id)))
  const read = (db: Database): Record<string, string[]> => {
    const all = tables(db, drawn(db, both), which.leaveOut ?? [], shared)
    return which.only === undefined ? all : Object.fromEntries(which.only.map((table) => [table, all[table] ?? []]))
  }
  return tablesApart(read(a), read(b), names)
}

/** How the phone's index reads otherwise than a computer's in the tables a node is drawn from; empty when alike. */
export function nodesApart(phone: Database, mac: Database): string[] {
  return indexesApart(phone, mac, ['the phone', 'the Mac'], { only: NODE_TABLES })
}

/** Every file under `dir`, by its path from it, with its size; a folder alone as its path and a slash. */
export function filesUnder(dir: string, leaveOut: (path: string) => boolean = () => false): string[] {
  const out: string[] = []
  const walk = (at: string): void => {
    for (const entry of readdirSync(join(dir, at), { withFileTypes: true })) {
      const path = at === '' ? entry.name : `${at}/${entry.name}`
      if (leaveOut(path)) continue
      if (entry.isDirectory()) {
        out.push(`${path}/`)
        walk(path)
      } else out.push(`${path} ${String(statSync(join(dir, path)).size)}`)
    }
  }
  walk('')
  return out.sort()
}
